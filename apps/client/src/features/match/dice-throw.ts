/**
 * Keyframes for the dice throw: a die thrown up that bounces on fixed hit times
 * (`DICE_HITS_MS`, the same timeline the dice sound is built on). Pure data, no
 * DOM: BoardDice plays them as two Web Animations (transform only).
 */

/** First throw height, in % of the die's own height. */
const THROW_HEIGHT = 22;
/** Each hop is this much of the one before. */
const HOP_DECAY = 0.55;
/** Apex scale of the first throw; later hops scale less. */
const THROW_SCALE = 0.1;
/** Rotation (deg) at each hit but the last; the last hit always ends upright. */
const IMPACT_ROTATION = [330, 400, 340, 375];

/** The die flattened by an impact. The settle pop starts from this pose. */
export const SQUASH = "scale(1.06, 0.9)";
export const SETTLE_MS = 180;
export const SETTLE_KEYFRAMES: Keyframe[] = [
  { transform: SQUASH },
  { transform: "scale(0.98, 1.04)", offset: 0.45 },
  { transform: "scale(1, 1)" },
];

export interface ThrowKeyframes {
  /** Moves the die body: throw, hops, squash at each hit. */
  body: Keyframe[];
  /**
   * Moves the face strip (one face per hit, `hits.length` faces tall). Holds a
   * face and jumps only at the hit offsets. The last hit is the landing, where
   * the static face with the real value takes over, so the strip holds there.
   */
  faces: Keyframe[];
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function pose(y: number, rotate: number, sx: number, sy: number) {
  return `translateY(${round(y)}%) rotate(${round(rotate)}deg) scale(${round(sx)}, ${round(sy)})`;
}

export function buildThrowKeyframes(hits: readonly number[], duration: number): ThrowKeyframes {
  const n = hits.length;
  const offsets = hits.map((h) => h / duration);
  const rotationAt = (i: number) =>
    i === n - 1 ? 360 : IMPACT_ROTATION[i % IMPACT_ROTATION.length]!;

  const body: Keyframe[] = [{ offset: 0, transform: pose(0, 0, 1, 1), easing: "ease-out" }];
  let previousOffset = 0;
  let previousRotation = 0;
  let height = THROW_HEIGHT;
  for (let i = 0; i < n; i++) {
    const scale = 1 + THROW_SCALE * (height / THROW_HEIGHT);
    // Up: ease-out to the apex. Down: ease-in to the hit.
    body.push({
      offset: (previousOffset + offsets[i]!) / 2,
      transform: pose(-height, (previousRotation + rotationAt(i)) / 2, scale, scale),
      easing: "ease-in",
    });
    body.push({
      offset: offsets[i]!,
      transform: pose(0, rotationAt(i), 1.06, 0.9),
      easing: "ease-out",
    });
    previousOffset = offsets[i]!;
    previousRotation = rotationAt(i);
    height *= HOP_DECAY;
  }
  if (previousOffset < 1) body.push({ offset: 1, transform: pose(0, 360, 1.06, 0.9) });

  const shift = (index: number) => `translateY(${round((-index * 100) / n)}%)`;
  const faces: Keyframe[] = [{ offset: 0, transform: shift(0), easing: "step-end" }];
  for (let i = 0; i < n - 1; i++) {
    faces.push({
      offset: offsets[i]!,
      transform: shift(i + 1),
      easing: "step-end",
    });
  }
  faces.push({ offset: 1, transform: shift(n - 1) });

  return { body, faces };
}
