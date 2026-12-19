import { describe, expect, it } from "vitest";
import { TIMINGS } from "@ludo/shared";
import { createFlash } from "./flash";

const STEP = TIMINGS.legalFlashStep;
const DURATION = TIMINGS.legalFlashDuration;

describe("createFlash", () => {
  it("is on at the start, off after one step, on again after two", () => {
    const flash = createFlash();
    flash.update(["a", "b"], false, 1000);

    expect(flash.isOn(1000)).toBe(true);
    expect(flash.isOn(1000 + STEP - 1)).toBe(true);
    expect(flash.isOn(1000 + STEP)).toBe(false);
    expect(flash.isOn(1000 + 2 * STEP)).toBe(true);
  });

  it("names the next step, and null once it is over", () => {
    const flash = createFlash();
    flash.update(["a"], false, 1000);

    expect(flash.nextStepAt(1000)).toBe(1000 + STEP);
    expect(flash.nextStepAt(1000 + STEP + 10)).toBe(1000 + 2 * STEP);
    expect(flash.nextStepAt(1000 + DURATION)).toBeNull();
  });

  it("holds still after the duration", () => {
    const flash = createFlash();
    flash.update(["a"], false, 0);

    for (const at of [DURATION, DURATION + STEP, DURATION + 2 * STEP, DURATION + 10_000]) {
      expect(flash.isOn(at)).toBe(false);
      expect(flash.nextStepAt(at)).toBeNull();
    }
  });

  it("restarts when the set changes", () => {
    const flash = createFlash();
    flash.update(["a"], false, 0);
    expect(flash.isOn(STEP)).toBe(false);

    flash.update(["a", "b"], false, STEP);
    expect(flash.isOn(STEP)).toBe(true);
    expect(flash.nextStepAt(STEP)).toBe(2 * STEP);
  });

  it("restarts after the flash ended when a different set comes", () => {
    const flash = createFlash();
    flash.update(["a"], false, 0);
    flash.update(["b"], false, DURATION + 500);

    expect(flash.isOn(DURATION + 500)).toBe(true);
    expect(flash.nextStepAt(DURATION + 500)).not.toBeNull();
  });

  it("does not restart for the same set, in any order", () => {
    const flash = createFlash();
    flash.update(["a", "b"], false, 0);
    flash.update(["b", "a"], false, STEP);

    expect(flash.isOn(STEP)).toBe(false);
    expect(flash.nextStepAt(STEP)).toBe(2 * STEP);
  });

  it("stops on an empty set", () => {
    const flash = createFlash();
    flash.update(["a"], false, 0);
    flash.update([], false, 100);

    expect(flash.isOn(100)).toBe(false);
    expect(flash.nextStepAt(100)).toBeNull();
  });

  it("never turns on under reduced motion", () => {
    const flash = createFlash();
    flash.update(["a"], true, 0);

    expect(flash.isOn(0)).toBe(false);
    expect(flash.isOn(2 * STEP)).toBe(false);
    expect(flash.nextStepAt(0)).toBeNull();
  });
});
