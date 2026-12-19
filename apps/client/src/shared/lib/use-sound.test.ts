import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The sources of every <audio> element the module created, in order. */
let created: string[] = [];

/** In-memory localStorage (this test environment has none). */
const store = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  clear: () => store.clear(),
};

beforeEach(() => {
  created = [];
  vi.resetModules();
  store.clear();
  vi.stubGlobal("localStorage", localStorage);
  // jsdom has no media playback; record what would be played instead.
  vi.stubGlobal(
    "Audio",
    class {
      src: string;
      paused = true;
      volume = 1;
      preload = "";
      currentTime = 0;
      constructor(src: string) {
        this.src = src;
        created.push(src);
      }
      play() {
        return Promise.resolve();
      }
      pause() {}
      load() {}
      removeAttribute() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sound packs", () => {
  it("plays from the cinematic pack by default", async () => {
    const { playSound } = await import("./use-sound");
    playSound("diceRoll");
    expect(created).toEqual(["/sounds/cinematic/dice-roll.ogg"]);
  });

  it("switches to the chosen pack, plays a sample and remembers it", async () => {
    const { useSound, playSound } = await import("./use-sound");
    const { setPack, pack } = useSound();
    playSound("diceRoll");

    setPack("garden");

    expect(pack.value).toBe("garden");
    expect(localStorage.getItem("ludo:sound-pack")).toBe("garden");
    playSound("diceRoll");
    expect(created).toEqual([
      "/sounds/cinematic/dice-roll.ogg",
      "/sounds/garden/my-turn.ogg",
      "/sounds/garden/dice-roll.ogg",
    ]);
  });

  it("starts with the saved pack and ignores an unknown one", async () => {
    localStorage.setItem("ludo:sound-pack", "playful");
    let { playSound } = await import("./use-sound");
    playSound("win");
    expect(created.at(-1)).toBe("/sounds/playful/win.ogg");

    vi.resetModules();
    localStorage.setItem("ludo:sound-pack", "no-such-pack");
    ({ playSound } = await import("./use-sound"));
    playSound("win");
    expect(created.at(-1)).toBe("/sounds/cinematic/win.ogg");
  });
});
