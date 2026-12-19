/**
 * The motion timeline: where each token is drawn at a given time. Pure — time
 * is always passed in, never read.
 *
 * A glide walks the move's whole path in one run, linear, timed from the first
 * `now` that sees its nonce (hold at the start cell until its delay is over).
 * Any other change of a token's resting spot is a short linear tween from where
 * it is drawn right now, so a capture or a lifted stack never jumps. A token
 * seen for the first time, or any change under reduced motion, jumps.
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

function at(track: Track, now: number): Point {
  const { points, start, duration } = track;
  if (now <= start) return points[0]!;
  if (now >= start + duration) return track.target;
  const legs = points.length - 1;
  const progress = ((now - start) / duration) * legs;
  const leg = Math.min(Math.floor(progress), legs - 1);
  const t = progress - leg;
  const a = points[leg]!;
  const b = points[leg + 1]!;
  return { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t };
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
            start: now + glide.delay,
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
