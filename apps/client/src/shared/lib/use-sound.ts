import { ref } from "vue";

/**
 * Sound file names, the same in every pack. Files are served from
 * apps/client/public/sounds/<pack>/<file>.ogg and rendered from
 * sfx/packs/<pack>/patches/*.json; sfx/SOUND_STYLE.md says when each one
 * plays and why.
 */
const SOUND_FILE = {
  diceRoll: "dice-roll",
  tokenSelect: "token-select",
  tokenLand: "token-land",
  myTurn: "my-turn",
  tokenCaptureWin: "token-capture-win",
  tokenCaptureSad: "token-capture-sad",
  tokenCaptureWow: "token-capture-wow",
  gameStart: "game-start",
  win: "win",
  gameOver: "game-over",
} as const;

export type SoundName = keyof typeof SOUND_FILE;

/** Sound packs the player can choose in Settings. The first one is the default. */
export const SOUND_PACKS = ["cinematic", "warm-cozy", "playful", "garden"] as const;
export type SoundPack = (typeof SOUND_PACKS)[number];

const PACK_STORAGE_KEY = "ludo:sound-pack";

function readPack(): SoundPack {
  try {
    const stored = localStorage.getItem(PACK_STORAGE_KEY);
    if (SOUND_PACKS.includes(stored as SoundPack)) return stored as SoundPack;
  } catch {
    /* storage unavailable — use the default */
  }
  return SOUND_PACKS[0];
}

/** Shared pack choice — every play call reads it. */
const pack = ref<SoundPack>(readPack());

function soundSrc(name: SoundName): string {
  return `/sounds/${pack.value}/${SOUND_FILE[name]}.ogg`;
}

/**
 * Per-sound volume trim. The files are already mastered to the loudness
 * ladder in sfx/SOUND_STYLE.md, so every sound plays at full volume. Add an
 * entry only to trim one sound without rendering it again.
 */
const VOLUME: Partial<Record<SoundName, number>> = {};
const DEFAULT_VOLUME = 1;

/**
 * A distant sound: another player's dice, across the table. Quieter, and a
 * low-pass takes off the bright click of the impacts, as air and distance do.
 * No delay or reverb, so it still starts on `audibleAt`.
 */
const DISTANT = { gain: 0.45, lowpassHz: 1800 };

export interface PlayOptions {
  /** Play it as if it comes from across the table (another player's dice). */
  distant?: boolean;
}

const STORAGE_KEY = "ludo:sound-muted";

function readMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Shared mute state — one source of truth for the toggle and every play call. */
const muted = ref(readMuted());

/**
 * Playback runs on Web Audio, so a sound starts at a known time on the audio
 * clock and the page knows when it reaches the speaker. An `<audio>` element
 * hides that: on iPhones it sounds ~150 ms after `play()` resolves, so the dice
 * throw ran ahead of its impacts. See decisions/0009.
 *
 * iOS puts Web Audio in the "ambient" category, which the silent switch mutes.
 * The "playback" audio session (iOS 17+) plays with the switch on, as media
 * elements did. Set it before the context starts.
 */
interface AudioSessionNavigator {
  audioSession?: { type: string };
}

/** Files decode on their own small context, so they load before the first gesture. */
const DECODE_RATE = 48_000;
/** A sound starts this far ahead on the audio clock, so its start time is exact. */
const START_AHEAD_S = 0.01;
/** A context whose clock has not moved for this long between two gestures is dead. */
const DEAD_CLOCK_MS = 500;

/** Decoded files of the current pack, loaded once. */
let buffers = new Map<SoundName, Promise<AudioBuffer | null>>();
let decoder: OfflineAudioContext | null = null;
/**
 * The playback context. Made in a user gesture (iOS starts it only there) and
 * closed when the page hides or the game is muted. See `sleep`.
 */
let context: AudioContext | null = null;
/** The context's clock at a gesture, to see if it moves. See `clockStopped`. */
let clockSample = { at: 0, time: 0 };

function load(name: SoundName): Promise<AudioBuffer | null> {
  let buffer = buffers.get(name);
  if (!buffer) {
    decoder ??= new OfflineAudioContext(1, 1, DECODE_RATE);
    const d = decoder;
    buffer = fetch(soundSrc(name))
      .then((r) => r.arrayBuffer())
      .then((data) => d.decodeAudioData(data))
      .catch(() => null);
    buffers.set(name, buffer);
  }
  return buffer;
}

/** Load every sound of the current pack, so no play waits for a fetch. */
function loadPack(): void {
  for (const name of Object.keys(SOUND_FILE) as SoundName[]) void load(name);
}

/**
 * Start playback: make the context if there is none, resume it if it is not
 * running. Called from every user gesture, because iOS starts a context only
 * there. On touch screens only the end of a touch counts as a gesture.
 */
function wake(): void {
  if (muted.value) return;
  if (context && clockStopped(context)) sleep();
  if (!context) {
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = "playback";
    const ctx = new AudioContext({ latencyHint: "interactive" });
    // "interrupted" is iOS only (a call, Siri): such a context may never play again.
    ctx.onstatechange = () => {
      if ((ctx.state as string) === "interrupted" && context === ctx) sleep();
    };
    context = ctx;
    clockSample = { at: performance.now(), time: ctx.currentTime };
  }
  if (context.state !== "running") void context.resume().catch(() => {});
}

/**
 * True when the clock of the context has not moved since a gesture at least
 * `DEAD_CLOCK_MS` ago. After an app switch iOS can give a new context that
 * never plays, whatever its state says; a context with no sound output has a
 * clock that stands still. The next fresh context plays. Checked only at
 * gestures, so the events of one tap never replace the context they made.
 */
function clockStopped(ctx: AudioContext): boolean {
  const now = performance.now();
  if (now - clockSample.at < DEAD_CLOCK_MS) return false;
  const stopped = ctx.currentTime === clockSample.time;
  clockSample = { at: now, time: ctx.currentTime };
  return stopped;
}

/**
 * Close the context; the next gesture makes a fresh one. iOS can leave a
 * context that was running during a lock or an app switch silent for the rest
 * of the tab's life, even after a reload. A context closed before the page
 * hides is never hit. Closing also frees the audio session, so a muted game
 * does not stop music from other apps.
 */
function sleep(): void {
  const ctx = context;
  context = null;
  if (ctx) void ctx.close().catch(() => {});
}

if (typeof window !== "undefined" && "AudioContext" in window) {
  loadPack();
  for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"])
    window.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") sleep();
  });
  window.addEventListener("pagehide", sleep);
}

/** When a played sound starts. */
export interface SoundStart {
  /** `performance.now()` time when its first sample comes out of the speaker. */
  audibleAt: number;
}

/**
 * Play a sound effect. Resolves with the time it will be heard, so motion can
 * start on that exact moment, or with null when it does not play: muted, no
 * gesture yet, or the file did not load.
 */
export async function playSound(
  name: SoundName,
  options: PlayOptions = {},
): Promise<SoundStart | null> {
  if (muted.value || typeof AudioContext === "undefined") return null;
  const buffer = await load(name);
  const ctx = context;
  if (!buffer || !ctx || ctx.state !== "running" || muted.value) return null;
  try {
    return start(ctx, buffer, VOLUME[name] ?? DEFAULT_VOLUME, options.distant ?? false);
  } catch {
    return null; // a closed or broken context: stay silent, never reject
  }
}

function start(ctx: AudioContext, buffer: AudioBuffer, trim: number, distant: boolean): SoundStart {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  let out: AudioNode = source;
  if (distant) {
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = DISTANT.lowpassHz;
    out = out.connect(lowpass);
  }
  const volume = trim * (distant ? DISTANT.gain : 1);
  if (volume !== 1) {
    const gain = ctx.createGain();
    gain.gain.value = volume;
    out = out.connect(gain);
  }
  out.connect(ctx.destination);
  const when = ctx.currentTime + START_AHEAD_S;
  source.start(when);
  // The audio clock reaches `when`, then the sample still passes the
  // context's buffer (baseLatency) and the device (outputLatency).
  const outputLatency = ctx.outputLatency || 0;
  const delayS = when - ctx.currentTime + (ctx.baseLatency || 0) + outputLatency;
  return { audibleAt: performance.now() + delayS * 1000 };
}

export function useSound() {
  function toggleMuted(): void {
    muted.value = !muted.value;
    try {
      localStorage.setItem(STORAGE_KEY, muted.value ? "1" : "0");
    } catch {
      /* ignore storage failures (private mode, etc.) */
    }
    if (muted.value) sleep();
    else if (typeof AudioContext !== "undefined") wake();
  }

  /** Choose a sound pack, remember it, and play a short sample of it. */
  function setPack(next: SoundPack): void {
    if (next !== pack.value) {
      pack.value = next;
      buffers = new Map();
      loadPack();
      try {
        localStorage.setItem(PACK_STORAGE_KEY, next);
      } catch {
        /* ignore storage failures (private mode, etc.) */
      }
    }
    void playSound("myTurn");
  }

  return { muted, toggleMuted, playSound, pack, packs: SOUND_PACKS, setPack };
}
