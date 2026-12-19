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
 * Playback reuses a small pool of `<audio>` elements per sound.
 *
 * Two constraints shape this. Cloning a fresh element per hit retains it
 * forever — a match accumulated hundreds of live media elements, each a
 * platform-backed media session, which is what made iPhones crawl after a few
 * rounds. But the obvious alternative, Web Audio, is routed through iOS's
 * ambient audio category and so is silenced by the ringer switch, whereas
 * media-element playback is not. So: keep media elements, bound their number.
 */
const POOL_LIMIT = 3;

interface Pool {
  els: HTMLAudioElement[];
  /** Round-robin cursor, used only once the pool has reached its cap. */
  next: number;
}

const pools = new Map<SoundName, Pool>();

function createElement(name: SoundName): HTMLAudioElement {
  const el = new Audio(soundSrc(name));
  el.preload = "auto";
  el.volume = VOLUME[name] ?? DEFAULT_VOLUME;
  return el;
}

/**
 * An element to play `name` on. The pool grows only while hits genuinely
 * overlap, so most sounds never own more than one element; rapid repeats like
 * back-to-back token moves get up to `POOL_LIMIT` so they can still layer.
 */
function take(name: SoundName): HTMLAudioElement {
  let pool = pools.get(name);
  if (!pool) pools.set(name, (pool = { els: [], next: 0 }));

  const idle = pool.els.find((el) => el.paused);
  if (idle) return idle;

  if (pool.els.length < POOL_LIMIT) {
    const el = createElement(name);
    pool.els.push(el);
    return el;
  }

  // All of them are still playing — restart the least recently taken.
  const el = pool.els[pool.next]!;
  pool.next = (pool.next + 1) % pool.els.length;
  return el;
}

/**
 * Play a sound effect unless muted. Resolves with the element once it really
 * plays (an element takes some time from `play()` to sound), so a caller can
 * follow its clock. Resolves with null when muted or when playback is blocked.
 */
export function playSound(name: SoundName): Promise<HTMLAudioElement | null> {
  if (muted.value) return Promise.resolve(null);
  const el = take(name);
  try {
    el.currentTime = 0;
  } catch {
    /* not seekable until metadata arrives — it starts from 0 on its own */
  }
  // Autoplay may reject without a prior user gesture in this document — ignore.
  return el.play().then(
    () => el,
    () => null,
  );
}

/** Sounds loaded before their first play, again after a pack switch. */
const preloaded = new Set<SoundName>();

/**
 * Load a sound now, so its first play starts on time and not after a fetch.
 * Only for sounds whose timing matters (the dice sound follows the throw).
 */
export function preloadSound(name: SoundName): void {
  preloaded.add(name);
  take(name);
}

/**
 * Drop every pooled element (they point at the old pack's files). Detaching
 * the source lets the browser free each element's media resources, so a pack
 * switch never leaves extra live media elements behind.
 */
function releasePools(): void {
  for (const pool of pools.values()) {
    for (const el of pool.els) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
  }
  pools.clear();
  for (const name of preloaded) take(name);
}

export function useSound() {
  function toggleMuted(): void {
    muted.value = !muted.value;
    try {
      localStorage.setItem(STORAGE_KEY, muted.value ? "1" : "0");
    } catch {
      /* ignore storage failures (private mode, etc.) */
    }
  }

  /** Choose a sound pack, remember it, and play a short sample of it. */
  function setPack(next: SoundPack): void {
    if (next !== pack.value) {
      pack.value = next;
      releasePools();
      try {
        localStorage.setItem(PACK_STORAGE_KEY, next);
      } catch {
        /* ignore storage failures (private mode, etc.) */
      }
    }
    playSound("myTurn");
  }

  return { muted, toggleMuted, playSound, pack, packs: SOUND_PACKS, setPack };
}
