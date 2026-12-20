/**
 * The legal-token flash: when the set of legal tokens changes, their inner
 * circles switch on and off in steps for a short time, then hold still. Pure — time is
 * always passed in, never read.
 *
 * It starts "on" the moment the set becomes non-empty or changes to a
 * different set (compared as sets, so the order does not matter). An empty set
 * stops it. Under reduced motion it never runs.
 */
import { TIMINGS } from "@ludo/shared";

export interface Flash {
  /** Take the legal token IDs of a new scene; restarts the flash at `now` if the set changed. */
  update(legalIds: string[], reducedMotion: boolean, now: number): void;
  /** True while the flash is in an "on" step. */
  isOn(now: number): boolean;
  /** The next time `isOn` changes, or null when it never changes again. */
  nextStepAt(now: number): number | null;
}

export function createFlash(): Flash {
  let key = "";
  let start = 0;
  let running = false;

  const step = (now: number) => Math.floor((now - start) / TIMINGS.legalFlashStep);
  const end = () => start + TIMINGS.legalFlashDuration;
  const isOn = (now: number) => running && now < end() && step(now) % 2 === 0;

  return {
    update(legalIds, reducedMotion, now) {
      const next = reducedMotion ? "" : [...new Set(legalIds)].sort().join("|");
      if (next === key) return;
      key = next;
      start = now;
      running = next !== "";
    },

    isOn,

    nextStepAt(now) {
      if (!running || now >= end()) return null;
      const boundary = start + (step(now) + 1) * TIMINGS.legalFlashStep;
      if (boundary < end()) return boundary;
      // The last step: it only matters if it ends "on", because then the hold turns it off.
      return isOn(now) ? end() : null;
    },
  };
}
