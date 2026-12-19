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

/** Token `a` rests at (3, 0) and glides (0,0) -> (1,0) -> (2,0) -> (3,0) from `start`. */
const gliding = (nonce = 1, start = 1100): MotionInput => ({
  tokens: [{ id: "a", cx: 3, cy: 0 }],
  glide: {
    tokenId: "a",
    nonce,
    start,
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

  it("holds the token at the start cell until the glide starts", () => {
    const motion = createMotion();
    motion.update(gliding(), 1000);

    expect(posA(motion, 1000)).toEqual({ cx: 0, cy: 0 });
    expect(posA(motion, 1099)).toEqual({ cx: 0, cy: 0 });
    expect(motion.isActive(1050)).toBe(true);
  });

  it("walks the path in its time and ends on the target", () => {
    const motion = createMotion();
    motion.update(gliding(), 1000);
    const start = 1100;

    expect(posA(motion, start + 1.5 * STEP).cx).toBeCloseTo(1.5);
    expect(posA(motion, start + 3 * STEP)).toEqual({ cx: 3, cy: 0 });
    expect(motion.isActive(start + 3 * STEP - 1)).toBe(true);
    expect(motion.isActive(start + 3 * STEP)).toBe(false);
  });

  it("times the glide from its own start, however late an update first sees it", () => {
    const early = createMotion();
    early.update(gliding(), 1000);
    // A slow render: the first update comes after the glide has started.
    const late = createMotion();
    late.update(gliding(), 1100 + STEP);
    late.update(gliding(), 1100 + 2 * STEP);

    expect(posA(late, 1100 + STEP)).toEqual(posA(early, 1100 + STEP));
    expect(posA(late, 1100 + STEP).cx).toBeGreaterThan(0.5);
    expect(late.isActive(1100 + 3 * STEP)).toBe(false);
  });

  it("speeds up over the first half cell and slows down over the last half cell", () => {
    const motion = createMotion();
    motion.update(gliding(1, 0), 0);
    const speed = (t: number) => (posA(motion, t + 1).cx - posA(motion, t).cx) * STEP;

    // Behind a steady walk at the start, ahead of it near the end.
    expect(posA(motion, STEP / 4).cx).toBeLessThan(0.25);
    expect(posA(motion, 3 * STEP - STEP / 4).cx).toBeGreaterThan(2.75);
    // Steady in the middle, a bit faster than one cell per step to keep the total time.
    expect(speed(1.5 * STEP)).toBeCloseTo(speed(1.2 * STEP), 5);
    expect(speed(1.5 * STEP)).toBeGreaterThan(1);
    // No jump: slow at both ends.
    expect(speed(0)).toBeLessThan(0.1);
    expect(speed(3 * STEP - 2)).toBeLessThan(0.1);
  });

  it("rounds a corner of the path, and walks a straight run straight", () => {
    const motion = createMotion();
    // (0,0) -> (1,0) -> (1,1): a right-angle turn at (1,0).
    motion.update(
      {
        tokens: [{ id: "a", cx: 1, cy: 1 }],
        glide: {
          tokenId: "a",
          nonce: 1,
          start: 0,
          duration: 2 * STEP,
          points: [
            { cx: 0, cy: 0 },
            { cx: 1, cy: 0 },
            { cx: 1, cy: 1 },
          ],
        },
        reducedMotion: false,
      },
      0,
    );

    const corner = posA(motion, STEP);
    // Inside the turn, not on the corner cell's center.
    expect(corner.cx).toBeLessThan(1);
    expect(corner.cy).toBeGreaterThan(0);
    expect(Math.hypot(1 - corner.cx, corner.cy)).toBeLessThan(0.25);
    // Still on the straight first half of the first cell.
    expect(posA(motion, STEP / 4).cy).toBe(0);

    const straight = createMotion();
    straight.update(gliding(1, 0), 0);
    for (let t = 0; t <= 3 * STEP; t += 7) expect(posA(straight, t).cy).toBe(0);
  });

  it("restarts the glide for a new nonce", () => {
    const motion = createMotion();
    motion.update(gliding(1), 1000);
    motion.update(gliding(2, 5100), 5000);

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
    motion.update(gliding(1, 100), 0);
    const mid = 100 + 1.5 * STEP;
    motion.update(still(3, 4), mid);

    expect(posA(motion, mid)).toEqual({ cx: 1.5, cy: 0 });
    expect(posA(motion, mid + STEP / 2).cy).toBeCloseTo(2);
  });

  it("does not replay a glide when the target changes during the same pinned move", () => {
    const motion = createMotion();
    motion.update(gliding(1, 100), 0);
    const mid = 100 + STEP;
    const moved: MotionInput = { ...gliding(1, 100), tokens: [{ id: "a", cx: 3, cy: 2 }] };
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
