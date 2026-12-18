import { afterEach, describe, expect, it } from "vitest";
import { serverClockNow, syncServerClock } from "./server-clock";

afterEach(() => syncServerClock(0, 0));

describe("server clock", () => {
  it("is the device clock until the first sync", () => {
    expect(serverClockNow(5_000)).toBe(5_000);
  });

  it("adds the offset seen at the last sync", () => {
    syncServerClock(110_000, 100_000); // device 10 s slow
    expect(serverClockNow(100_500)).toBe(110_500);

    syncServerClock(95_000, 100_000); // device 5 s fast
    expect(serverClockNow(101_000)).toBe(96_000);
  });
});
