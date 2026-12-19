import { describe, expect, it } from "vitest";
import type { GameState } from "@ludo/shared";
import { captureCue } from "./capture-cue";

// Seat 0 is red, seat 1 is green, seat 2 is yellow; seat 1 is moving.
const state = {
  activeSeat: 1,
  seats: [
    { index: 0, color: "red" },
    { index: 1, color: "green" },
    { index: 2, color: "yellow" },
  ],
} as unknown as GameState;

describe("captureCue", () => {
  it("plays the joyful cue for the player who captured", () => {
    expect(captureCue(state, 1, "red")).toBe("tokenCaptureWin");
  });

  it("plays the sad cue for the player whose token was captured", () => {
    expect(captureCue(state, 0, "red")).toBe("tokenCaptureSad");
  });

  it("plays the wow cue for a player who is neither side", () => {
    expect(captureCue(state, 2, "red")).toBe("tokenCaptureWow");
  });

  it("plays the wow cue for a spectator", () => {
    expect(captureCue(state, null, "red")).toBe("tokenCaptureWow");
  });
});
