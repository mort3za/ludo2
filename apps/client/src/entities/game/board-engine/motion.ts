/**
 * The motion timeline: where each token is drawn at a given time. Pure — time
 * is always passed in, never read.
 *
 * A glide walks the move's whole path in one run from its own start time (on
 * the clock of the hop timers and sounds, not from the update that first sees
 * it), holding at the start cell until then. Any other change of a token's
 * resting spot is a short tween from where it is drawn right now, so a capture
 * or a lifted stack never jumps. A token seen for the first time, or any
 * change under reduced motion, jumps.
 *
 * Both speed up over the first half cell, slow down over the last half cell
 * and keep one speed between, in the same total time. At each turn of the
 * path the token follows a curve between the two half cells around the
 * corner, so it never changes direction at once.
 */
import { TIMINGS } from "@ludo/shared";
import type { Point, SceneGlide, SceneToken } from "./scene";

export interface MotionInput {
  tokens: Pick<SceneToken, "id" | "cx" | "cy">[];
  glide: SceneGlide | null;
  reducedMotion: boolean;
}

export interface Motion {
  /** Take a new scene; it starts any glide or tween it needs at `now`. */
  update(scene: MotionInput, now: number): void;
  /** Where each token is drawn at `now`. */
  positions(now: number): Map<string, Point>;
  /** True while anything still moves or waits to move. */
  isActive(now: number): boolean;
}

interface Track {
  target: Point;
  /** The polyline walked between `start` and `start + duration`. */
  points: Point[];
  start: number;
  duration: number;
  /** Set when the track is a glide. */
  nonce?: number;
}

const rest = (target: Point, now: number): Track => ({
  target,
  points: [target],
  start: now,
  duration: 0,
});

/**
 * Share of the path walked at share `u` of the time: speeds up over the first
 * half leg, slows down over the last half leg, one speed between.
 */
function eased(u: number, legs: number): number {
  const ramp = Math.min(0.5, 0.5 / legs);
  const top = 1 / (1 - ramp);
  if (u < ramp) return (top * u * u) / (2 * ramp);
  if (u > 1 - ramp) return 1 - (top * (1 - u) ** 2) / (2 * ramp);
  return top * (u - ramp / 2);
}

const lerp = (a: Point, b: Point, t: number): Point => ({
  cx: a.cx + (b.cx - a.cx) * t,
  cy: a.cy + (b.cy - a.cy) * t,
});

/**
 * The point `progress` legs along the polyline. Within half a leg of an inner
 * point the path is a quadratic curve from the middle of the leg before to the
 * middle of the leg after, with that point as control: round at a turn,
 * straight on a straight run.
 */
function along(points: Point[], progress: number): Point {
  const legs = points.length - 1;
  const corner = Math.round(progress);
  if (corner > 0 && corner < legs) {
    const s = progress - corner + 0.5;
    const from = lerp(points[corner - 1]!, points[corner]!, 0.5);
    const to = lerp(points[corner]!, points[corner + 1]!, 0.5);
    return lerp(lerp(from, points[corner]!, s), lerp(points[corner]!, to, s), s);
  }
  const leg = Math.min(Math.floor(progress), legs - 1);
  return lerp(points[leg]!, points[leg + 1]!, progress - leg);
}

function at(track: Track, now: number): Point {
  const { points, start, duration } = track;
  if (now <= start) return points[0]!;
  if (now >= start + duration) return track.target;
  const legs = points.length - 1;
  return along(points, eased((now - start) / duration, legs) * legs);
}

const samePoint = (a: Point, b: Point) =>
  Math.abs(a.cx - b.cx) < 1e-9 && Math.abs(a.cy - b.cy) < 1e-9;

export function createMotion(): Motion {
  let tracks = new Map<string, Track>();

  return {
    update(scene, now) {
      const next = new Map<string, Track>();
      for (const token of scene.tokens) {
        const target = { cx: token.cx, cy: token.cy };
        const old = tracks.get(token.id);
        const glide = scene.glide?.tokenId === token.id ? scene.glide : null;

        if (scene.reducedMotion) {
          next.set(token.id, rest(target, now));
        } else if (glide && glide.nonce !== old?.nonce) {
          next.set(token.id, {
            target,
            points: glide.points,
            start: glide.start,
            duration: glide.duration,
            nonce: glide.nonce,
          });
        } else if (!old) {
          next.set(token.id, rest(target, now));
        } else if (samePoint(old.target, target)) {
          next.set(token.id, old);
        } else {
          next.set(token.id, {
            target,
            points: [at(old, now), target],
            start: now,
            duration: TIMINGS.tokenStep,
            // A target change during a pinned move must not replay its glide.
            nonce: glide?.nonce,
          });
        }
      }
      tracks = next;
    },

    positions(now) {
      const map = new Map<string, Point>();
      for (const [id, track] of tracks) map.set(id, at(track, now));
      return map;
    },

    isActive(now) {
      for (const track of tracks.values()) if (now < track.start + track.duration) return true;
      return false;
    },
  };
}
