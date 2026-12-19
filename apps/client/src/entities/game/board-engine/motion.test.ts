import { describe, expect, it } from "vitest";
import { TIMINGS } from "@ludo/shared";
import { createMotion } from "./motion";
import type { MotionInput } from "./motion";

const STEP = TIMINGS.tokenStep;

const still = (cx: number, cy: number, reducedMotion = false): MotionInput => ({
  tokens: [{ id: "a", cx, cy }],
  glide: null,
  reducedMotion,
});

/** Token `a` rests at (3, 0) and glides (0,0) -> (1,0) -> (2,0) -> (3,0) after `delay`. */
const gliding = (nonce = 1, delay = 100): MotionInput => ({
  tokens: [{ id: "a", cx: 3, cy: 0 }],
  glide: {
    tokenId: "a",
    nonce,
    delay,
    duration: 3 * STEP,
    points: [0, 1, 2, 3].map((cx) => ({ cx, cy: 0 })),
  },
  reducedMotion: false,
});

const posA = (motion: ReturnType<typeof createMotion>, now: number) =>
  motion.positions(now).get("a")!;

describe("createMotion", () => {
  it("puts a new token at its target without a tween", () => {
    const motion = createMotion();
    motion.update(still(2, 5), 1000);

    expect(posA(motion, 1000)).toEqual({ cx: 2, cy: 5 });
    expect(motion.isActive(1000)).toBe(false);
  });

  it("holds the token at the start cell until the glide delay is over", () => {
    const motion = createMotion();
    motion.update(gliding(), 1000);

    expect(posA(motion, 1000)).toEqual({ cx: 0, cy: 0 });
    expect(posA(motion, 1099)).toEqual({ cx: 0, cy: 0 });
    expect(motion.isActive(1050)).toBe(true);
  });

  it("walks the path linearly and ends on the target", () => {
    const motion = createMotion();
    motion.update(gliding(), 1000);
    const start = 1100;

    expect(posA(motion, start + 1.5 * STEP).cx).toBeCloseTo(1.5);
    expect(posA(motion, start + 2.25 * STEP).cx).toBeCloseTo(2.25);
    expect(posA(motion, start + 3 * STEP)).toEqual({ cx: 3, cy: 0 });
    expect(motion.isActive(start + 3 * STEP - 1)).toBe(true);
    expect(motion.isActive(start + 3 * STEP)).toBe(false);
  });

  it("times the glide from the first update that sees its nonce, and keeps it on later updates", () => {
    const motion = createMotion();
    motion.update(gliding(), 1000);
    motion.update(gliding(), 1100 + STEP);

    expect(posA(motion, 1100 + STEP).cx).toBeCloseTo(1);
  });

  it("restarts the glide for a new nonce", () => {
    const motion = createMotion();
    motion.update(gliding(1), 1000);
    motion.update(gliding(2), 5000);

    expect(posA(motion, 5000)).toEqual({ cx: 0, cy: 0 });
    expect(motion.isActive(5050)).toBe(true);
  });

  it("tweens a changed target from the current drawn position over one token step", () => {
    const motion = createMotion();
    motion.update(still(0, 0), 0);
    motion.update(still(10, 0), 1000);

    expect(posA(motion, 1000).cx).toBe(0);
    expect(posA(motion, 1000 + STEP / 2).cx).toBeCloseTo(5);
    expect(posA(motion, 1000 + STEP).cx).toBe(10);
    expect(motion.isActive(1000 + STEP - 1)).toBe(true);
    expect(motion.isActive(1000 + STEP)).toBe(false);
  });

  it("starts a tween from the position reached mid-glide", () => {
    const motion = createMotion();
    motion.update(gliding(), 0);
    const mid = 100 + 1.5 * STEP;
    motion.update(still(3, 4), mid);

    expect(posA(motion, mid)).toEqual({ cx: 1.5, cy: 0 });
    expect(posA(motion, mid + STEP / 2).cy).toBeCloseTo(2);
  });

  it("does not replay a glide when the target changes during the same pinned move", () => {
    const motion = createMotion();
    motion.update(gliding(1), 0);
    const mid = 100 + STEP;
    const moved: MotionInput = { ...gliding(1), tokens: [{ id: "a", cx: 3, cy: 2 }] };
    motion.update(moved, mid);
    const later = mid + 5 * STEP;
    motion.update(moved, later);

    expect(posA(motion, later)).toEqual({ cx: 3, cy: 2 });
    expect(motion.isActive(later)).toBe(false);
  });

  it("jumps under reduced motion", () => {
    const motion = createMotion();
    motion.update(still(0, 0, true), 0);
    motion.update(still(10, 0, true), 1000);

    expect(posA(motion, 1000)).toEqual({ cx: 10, cy: 0 });
    expect(motion.isActive(1000)).toBe(false);
  });

  it("forgets tokens that left the scene", () => {
    const motion = createMotion();
    motion.update(still(0, 0), 0);
    motion.update({ tokens: [], glide: null, reducedMotion: false }, 10);

    expect(motion.positions(10).size).toBe(0);
  });
});
