import { describe, expect, it } from "vitest";
import { DICE_HITS_MS, TIMINGS } from "@ludo/shared";
import { buildThrowKeyframes } from "./dice-throw";

const { body, faces } = buildThrowKeyframes(DICE_HITS_MS, TIMINGS.diceReveal);
const hitOffsets = DICE_HITS_MS.map((h) => h / TIMINGS.diceReveal);
const translateY = (k: Keyframe) =>
  Number(/translateY\((-?[\d.]+)%\)/.exec(String(k.transform))![1]);

describe("buildThrowKeyframes", () => {
  it("puts an impact pose exactly at every hit offset", () => {
    for (const offset of hitOffsets) {
      const k = body.find((b) => b.offset === offset);
      expect(k, `no keyframe at ${offset}`).toBeDefined();
      expect(translateY(k!)).toBe(0);
      expect(k!.transform).toContain("scale(1.06, 0.9)");
    }
  });

  it("lifts the die between hits, with hops that get lower", () => {
    const apexes = body.filter((k) => translateY(k) < 0).map((k) => -translateY(k));
    expect(apexes).toHaveLength(DICE_HITS_MS.length);
    expect(apexes[0]).toBe(22);
    for (let i = 1; i < apexes.length; i++) {
      expect(apexes[i]! / apexes[i - 1]!).toBeCloseTo(0.55, 1);
    }
  });

  it("keeps the offsets in order and ends at 1 on an upright die", () => {
    const offsets = body.map((k) => k.offset!);
    expect(offsets[0]).toBe(0);
    expect(offsets.at(-1)).toBe(1);
    for (let i = 1; i < offsets.length; i++) expect(offsets[i]).toBeGreaterThan(offsets[i - 1]!);
    expect(body.at(-1)!.transform).toContain("rotate(360deg)");
  });

  it("changes the face only at a hit and holds the last one", () => {
    expect(faces[0]!.offset).toBe(0);
    expect(faces.at(-1)!.offset).toBe(1);
    for (let i = 1; i < faces.length; i++) {
      if (faces[i]!.transform !== faces[i - 1]!.transform) {
        expect(hitOffsets).toContain(faces[i]!.offset);
      }
    }
    // Hits 1-4 show four different faces; the real value takes over at the last hit.
    const shown = new Set(faces.map((k) => k.transform));
    expect(shown.size).toBe(DICE_HITS_MS.length);
    expect(faces.at(-1)!.transform).toBe(faces.at(-2)!.transform);
  });

  it("uses step easing on the faces so they jump, not slide", () => {
    for (const k of faces.slice(0, -1)) expect(k.easing).toBe("step-end");
  });
});
