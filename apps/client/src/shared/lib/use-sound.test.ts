import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Every file the module fetched, in order. */
let fetched: string[] = [];
/** Buffers handed to a source that started, with its start time. */
let started: { buffer: unknown; when: number }[] = [];
let contexts: FakeContext[] = [];
let sessionTypeAtCreate: string | undefined;
const audioSession = { type: "auto" };

/** In-memory localStorage (this test environment has none). */
const store = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  clear: () => store.clear(),
};

class FakeContext {
  state = "suspended";
  currentTime = 2;
  baseLatency = 0.005;
  outputLatency = 0.02;
  destination = {};
  constructor() {
    sessionTypeAtCreate = audioSession.type;
    contexts.push(this);
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  suspend() {
    this.state = "suspended";
    return Promise.resolve();
  }
  createBufferSource() {
    const source = {
      buffer: null as unknown,
      connect: (node: unknown) => node,
      start: (when: number) => void started.push({ buffer: source.buffer, when }),
    };
    return source;
  }
  createGain() {
    return { gain: { value: 1 }, connect: (node: unknown) => node };
  }
}

/** Decodes a file to a fake buffer that names it. */
class FakeOfflineContext {
  decodeAudioData(data: { url: string }) {
    return Promise.resolve({ url: data.url });
  }
}

beforeEach(() => {
  fetched = [];
  started = [];
  contexts = [];
  sessionTypeAtCreate = undefined;
  audioSession.type = "auto";
  vi.resetModules();
  store.clear();
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("OfflineAudioContext", FakeOfflineContext);
  vi.stubGlobal("fetch", (url: string) => {
    fetched.push(url);
    return Promise.resolve({ arrayBuffer: () => Promise.resolve({ url }) });
  });
  Object.defineProperty(navigator, "audioSession", { value: audioSession, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A user gesture: iOS starts audio only in one. */
async function tap() {
  window.dispatchEvent(new Event("pointerdown"));
  await Promise.resolve();
}

describe("sound engine", () => {
  it("loads every sound of the pack before the first play", async () => {
    await import("./use-sound");
    expect(fetched).toHaveLength(10);
    expect(fetched).toContain("/sounds/cinematic/dice-roll.ogg");
  });

  it("is silent until a gesture starts the audio, then plays", async () => {
    const { playSound } = await import("./use-sound");
    expect(await playSound("diceRoll")).toBeNull();
    expect(started).toHaveLength(0);

    await tap();
    expect(await playSound("diceRoll")).not.toBeNull();
    expect(started).toEqual([{ buffer: { url: "/sounds/cinematic/dice-roll.ogg" }, when: 2.01 }]);
  });

  it("uses the playback audio session, so the iPhone silent switch does not mute it", async () => {
    await import("./use-sound");
    await tap();
    expect(contexts).toHaveLength(1);
    expect(sessionTypeAtCreate).toBe("playback");
  });

  it("tells when the sound comes out of the speaker", async () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const { playSound } = await import("./use-sound");
    await tap();
    const start = await playSound("diceRoll");
    // 10 ms ahead on the audio clock + 5 ms base + 20 ms output latency.
    expect(start!.audibleAt).toBeCloseTo(1035);
  });

  it("stays silent when muted and suspends the audio, so other apps' music plays", async () => {
    const { useSound, playSound } = await import("./use-sound");
    await tap();
    useSound().toggleMuted();
    await Promise.resolve();

    expect(contexts[0]!.state).toBe("suspended");
    expect(await playSound("diceRoll")).toBeNull();
    expect(started).toHaveLength(0);

    useSound().toggleMuted();
    await Promise.resolve();
    expect(await playSound("diceRoll")).not.toBeNull();
  });
});

describe("sound packs", () => {
  it("switches to the chosen pack, plays a sample and remembers it", async () => {
    const { useSound } = await import("./use-sound");
    await tap();
    const { setPack, pack } = useSound();

    setPack("garden");
    await vi.waitFor(() => expect(started).toHaveLength(1));

    expect(pack.value).toBe("garden");
    expect(localStorage.getItem("ludo:sound-pack")).toBe("garden");
    expect(fetched).toContain("/sounds/garden/dice-roll.ogg");
    expect(started[0]!.buffer).toEqual({ url: "/sounds/garden/my-turn.ogg" });
  });

  it("starts with the saved pack and ignores an unknown one", async () => {
    localStorage.setItem("ludo:sound-pack", "playful");
    await import("./use-sound");
    expect(fetched[0]).toMatch(/^\/sounds\/playful\//);

    vi.resetModules();
    fetched = [];
    localStorage.setItem("ludo:sound-pack", "no-such-pack");
    await import("./use-sound");
    expect(fetched[0]).toMatch(/^\/sounds\/cinematic\//);
  });
});
