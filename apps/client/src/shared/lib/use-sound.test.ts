import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Every file the module fetched, in order. */
let fetched: string[] = [];
/** Buffers handed to a source that started, with its start time. */
let started: { buffer: unknown; when: number }[] = [];
let contexts: FakeContext[] = [];
/** Gain and filter nodes made for played sounds. */
let nodes: Record<string, unknown>[] = [];
let sessionTypeAtCreate: string | undefined;
const audioSession = { type: "auto" };
/** Page events of this test only (each test loads a fresh module that listens). */
let windowEvents = new EventTarget();
let documentEvents = new EventTarget();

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
  onstatechange: (() => void) | null = null;
  constructor() {
    sessionTypeAtCreate = audioSession.type;
    contexts.push(this);
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  close() {
    this.state = "closed";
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
    const node = { kind: "gain", gain: { value: 1 }, connect: (next: unknown) => next };
    nodes.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = {
      kind: "filter",
      type: "",
      frequency: { value: 0 },
      connect: (next: unknown) => next,
    };
    nodes.push(node);
    return node;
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
  nodes = [];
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
  windowEvents = new EventTarget();
  documentEvents = new EventTarget();
  vi.spyOn(window, "addEventListener").mockImplementation((type, fn, options) =>
    windowEvents.addEventListener(type, fn, options),
  );
  vi.spyOn(document, "addEventListener").mockImplementation((type, fn, options) =>
    documentEvents.addEventListener(type, fn, options),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A user gesture: iOS starts audio only in one. */
async function tap() {
  windowEvents.dispatchEvent(new Event("pointerdown"));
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

  it("plays at full volume with no filter by default", async () => {
    const { playSound } = await import("./use-sound");
    await tap();
    await playSound("diceRoll");
    expect(nodes).toEqual([]);
  });

  it("plays a distant sound quieter and duller, still on time", async () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const { playSound } = await import("./use-sound");
    await tap();
    const start = await playSound("diceRoll", { distant: true });

    const filter = nodes.find((n) => n.kind === "filter") as {
      type: string;
      frequency: { value: number };
    };
    const gain = nodes.find((n) => n.kind === "gain") as { gain: { value: number } };
    expect(filter.type).toBe("lowpass");
    expect(filter.frequency.value).toBeLessThan(4000);
    expect(gain.gain.value).toBeLessThan(1);
    expect(start!.audibleAt).toBeCloseTo(1035);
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

  it("stays silent when muted and closes the audio, so other apps' music plays", async () => {
    const { useSound, playSound } = await import("./use-sound");
    await tap();
    useSound().toggleMuted();

    expect(contexts[0]!.state).toBe("closed");
    expect(await playSound("diceRoll")).toBeNull();
    await tap();
    expect(contexts).toHaveLength(1);
    expect(started).toHaveLength(0);

    useSound().toggleMuted();
    await Promise.resolve();
    expect(await playSound("diceRoll")).not.toBeNull();
  });

  // iOS can keep a context that was running through a lock or an app switch
  // silent for the rest of the tab's life, so it never lives through one.
  it("closes the audio when the page hides and starts a fresh one on the next tap", async () => {
    const { playSound } = await import("./use-sound");
    await tap();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    documentEvents.dispatchEvent(new Event("visibilitychange"));

    expect(contexts[0]!.state).toBe("closed");
    expect(await playSound("diceRoll")).toBeNull();

    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await tap();
    expect(contexts).toHaveLength(2);
    expect(await playSound("diceRoll")).not.toBeNull();
  });

  it("drops a context that iOS interrupted and starts a fresh one on the next tap", async () => {
    await import("./use-sound");
    await tap();
    contexts[0]!.state = "interrupted";
    contexts[0]!.onstatechange!();

    expect(contexts[0]!.state).toBe("closed");
    await tap();
    expect(contexts).toHaveLength(2);
    expect(contexts[1]!.state).toBe("running");
  });

  // After an app switch iOS can give a context that says "running" but never
  // plays. Its clock stands still; only a fresh context plays again.
  it("replaces a context whose clock stood still since the last tap", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { playSound } = await import("./use-sound");
    await tap();
    now += 100;
    await tap(); // the same touch: too soon to judge the clock
    expect(contexts).toHaveLength(1);

    now += 1000;
    await tap(); // the clock did not move in 1.1 s
    expect(contexts[0]!.state).toBe("closed");
    expect(contexts).toHaveLength(2);
    expect(contexts[1]!.state).toBe("running");
    expect(await playSound("diceRoll")).not.toBeNull();
  });

  it("keeps a context whose clock moves", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    await import("./use-sound");
    await tap();
    now += 1000;
    contexts[0]!.currentTime += 1;
    await tap();
    expect(contexts).toHaveLength(1);
    expect(contexts[0]!.state).toBe("running");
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
