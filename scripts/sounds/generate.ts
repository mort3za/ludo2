/**
 * Synthesizes the 11 game sounds ("Grove": porcelain, wood, marimba, kalimba,
 * wind chime) into apps/client/public/sounds/*.ogg (Opus, mono, 48 kHz).
 *
 *   bun scripts/sounds/generate.ts           # write the sounds, print levels
 *   bun scripts/sounds/generate.ts --docs    # also preview.ogg + spectrogram PNGs
 *
 * Every tonal note comes from D major pentatonic (D E F# A B), so cues that
 * overlap never clash. Needs ffmpeg with libopus on PATH (or FFMPEG=...).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type Buf,
  SR,
  addMode,
  addNoise,
  buf,
  chime,
  kalimba,
  marimba,
  master,
  midi,
  peak,
  rng,
  room,
  wav,
} from "./synth";

const ROOT = resolve(import.meta.dir, "../..");
const OUT_DIR = join(ROOT, "apps/client/public/sounds");
/** Preview file and spectrograms (`--docs`); outside the repo, nothing to commit. */
const DOCS_DIR = join(tmpdir(), "ludo-sounds-preview");
const USE_SOUND = join(ROOT, "apps/client/src/shared/lib/use-sound.ts");
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";

/** D major pentatonic, by name. */
const N = {
  D3: midi(50), E3: midi(52), Fs3: midi(54), A3: midi(57), B3: midi(59),
  D4: midi(62), E4: midi(64), Fs4: midi(66), A4: midi(69), B4: midi(71),
  D5: midi(74), E5: midi(76), Fs5: midi(78), A5: midi(81), B5: midi(83),
  D6: midi(86), E6: midi(88), Fs6: midi(90), A6: midi(93), B6: midi(95),
  D7: midi(98), E7: midi(100),
}; // prettier-ignore

interface Recipe {
  file: string;
  /** Key in use-sound.ts SOUND_SRC / VOLUME. */
  key: string;
  render: () => Buf;
}

// ---------------------------------------------------------------------------
// Recipes

/** A wooden die hitting the cup (or the board): click + die modes + body. */
function diceImpact(out: Buf, r: () => number, t: number, amp: number, onBoard: boolean): void {
  addNoise(out, r, t, amp * 0.35, 0.0022, "bandpass", 2000 + r() * 1600, 1.4);
  const f1 = 1700 + r() * 900;
  addMode(out, t, f1, amp * 0.3, 0.009, 0.0004);
  addMode(out, t, f1 * (1.5 + r() * 0.3), amp * 0.14, 0.006, 0.0004);
  if (onBoard) {
    addMode(out, t, 210 + r() * 30, amp * 0.5, 0.035, 0.0008);
    addMode(out, t, 590 + r() * 40, amp * 0.18, 0.018, 0.0006);
  } else {
    addMode(out, t, 400 + r() * 50, amp * 0.3, 0.028, 0.0008);
    addMode(out, t, 880 + r() * 60, amp * 0.12, 0.014, 0.0006);
  }
}

function diceRoll(): Buf {
  const r = rng(7);
  const out = buf(1.4);
  // Shaken in a wooden cup: irregular, slowly thinning hits.
  let t = 0;
  let first = true;
  while (t < 0.56) {
    const amp = first ? 0.9 : (0.45 + 0.45 * r()) * (1 - 0.3 * (t / 0.56));
    diceImpact(out, r, t, amp, false);
    first = false;
    t += 0.03 + r() * 0.045;
  }
  // Tipped out: it lands on the board and rocks to rest by diceReveal (0.8 s).
  for (const [tt, a] of [
    [0.62, 1],
    [0.69, 0.55],
    [0.74, 0.32],
    [0.772, 0.17],
    [0.79, 0.08],
  ] as const) {
    diceImpact(out, r, tt, a, true);
  }
  return master(room(out, 0.12), { maxLen: 0.9, fadeOut: 0.05, lowpass: 7500 });
}

function tokenStep(): Buf {
  const r = rng(11);
  const out = buf(0.2);
  // A light wooden token set down on porcelain, with a faint A6 ping.
  addNoise(out, r, 0, 0.25, 0.0014, "bandpass", 3000, 0.9);
  addMode(out, 0, 520, 0.45, 0.008, 0.0006);
  addMode(out, 0, N.E7, 0.14, 0.012, 0.0005);
  addMode(out, 0, N.A6, 0.07, 0.028, 0.001);
  return master(room(out, 0.05, 0.1), { maxLen: 0.12, fadeOut: 0.04, lowpass: 7000 });
}

function tokenSelect(): Buf {
  const r = rng(13);
  const out = buf(0.5);
  // Crisp porcelain "tock" plus a small pitched D6 ping.
  addNoise(out, r, 0, 0.3, 0.0018, "bandpass", 3400, 1);
  addMode(out, 0, 720, 0.45, 0.012, 0.0006);
  addMode(out, 0, 1530, 0.18, 0.008, 0.0005);
  addMode(out, 0, N.E7, 0.16, 0.025, 0.0005);
  addMode(out, 0.003, N.D6, 0.2, 0.09, 0.0015);
  addMode(out, 0.003, N.D7, 0.04, 0.03, 0.0015);
  return master(room(out, 0.1, 0.2), { maxLen: 0.34, fadeOut: 0.08, lowpass: 8000 });
}

function turnChange(): Buf {
  const r = rng(17);
  const out = buf(1);
  // One soft low marimba note (A3), the 4x partial carries it on phones.
  marimba(out, r, 0, N.A3, { vel: 0.8 });
  addMode(out, 0, N.A3 * 3.97, 0.12, 0.12, 0.001);
  return master(room(out, 0.14), { maxLen: 0.75, fadeOut: 0.2, lowpass: 6000 });
}

function myTurn(): Buf {
  const r = rng(19);
  const out = buf(1.2);
  // Two rising kalimba notes, A4 -> D5: "your turn" lands on the tonic.
  kalimba(out, r, 0, N.A4, { vel: 0.8 });
  kalimba(out, r, 0.11, N.D5, { vel: 1 });
  addMode(out, 0.11, N.D6, 0.12, 0.25, 0.003); // airy octave
  return master(room(out, 0.15), { maxLen: 0.85, fadeOut: 0.25 });
}

function noMoves(): Buf {
  const r = rng(23);
  const out = buf(1);
  // Muted (dead-stroke) marimba falling a fourth, E4 -> B3.
  marimba(out, r, 0, N.E4, { vel: 0.75, tau: 0.45 });
  marimba(out, r, 0.14, N.B3, { vel: 0.7, tau: 0.5 });
  return master(room(out, 0.12), { maxLen: 0.55, fadeOut: 0.15, lowpass: 2200 });
}

function captureWin(): Buf {
  const r = rng(29);
  const out = buf(1.2);
  // Quick bright rising marimba D5 F#5 A5 D6, kalimba and a chime on the top.
  const notes = [N.D5, N.Fs5, N.A5, N.D6];
  notes.forEach((f, i) =>
    marimba(out, r, i * 0.065, f, { vel: 0.7 + i * 0.1, tau: i === 3 ? 1.4 : 0.8 }),
  );
  kalimba(out, r, 0.195, N.D6, { vel: 0.35 });
  chime(out, 0.2, N.A6, 0.05);
  return master(room(out, 0.15), { maxLen: 0.65, fadeOut: 0.2, lowpass: 8000 });
}

function captureSad(): Buf {
  const r = rng(31);
  const out = buf(1.4);
  // Soft hollow wood "bonk"...
  addNoise(out, r, 0, 0.35, 0.004, "bandpass", 1100, 1);
  addMode(out, 0, 262, 1.1, 0.06, 0.0012);
  addMode(out, 0, 545, 0.4, 0.03, 0.001);
  addMode(out, 0, 1160, 0.08, 0.012, 0.0008);
  // ...then a short, wistful fall that does not resolve (A4 F#4 E4).
  marimba(out, r, 0.13, N.A4, { vel: 0.55 });
  marimba(out, r, 0.25, N.Fs4, { vel: 0.5 });
  marimba(out, r, 0.39, N.E4, { vel: 0.5, tau: 1.2 });
  return master(room(out, 0.15), { maxLen: 0.9, fadeOut: 0.25, lowpass: 3500 });
}

function gameStart(): Buf {
  const r = rng(37);
  const out = buf(2);
  // Kalimba arpeggio up the scale over a soft marimba D3, faint chimes on top.
  marimba(out, r, 0, N.D3, { vel: 0.35 });
  [N.D4, N.Fs4, N.A4, N.D5, N.Fs5].forEach((f, i) =>
    kalimba(out, r, i * 0.09, f, { vel: 0.7 + i * 0.07 }),
  );
  chime(out, 0.36, N.A6, 0.06);
  chime(out, 0.45, N.D7, 0.05);
  chime(out, 0.56, N.Fs6, 0.04);
  return master(room(out, 0.16), { maxLen: 1.2, fadeOut: 0.35 });
}

function win(): Buf {
  const r = rng(41);
  const out = buf(2.6);
  // A short melodic phrase that lands on D6, marimba doubled by kalimba.
  const phrase: [number, number, number][] = [
    [0.0, N.A4, 0.7],
    [0.12, N.D5, 0.75],
    [0.24, N.E5, 0.75],
    [0.36, N.Fs5, 0.8],
    [0.6, N.A5, 0.85],
    [0.78, N.Fs5, 0.6],
    [0.96, N.D6, 1],
  ];
  for (const [t, f, v] of phrase) {
    marimba(out, r, t, f, { vel: v * 0.8, tau: t === 0.96 ? 1.6 : 1 });
    kalimba(out, r, t + 0.004, f, { vel: v * 0.5 });
  }
  marimba(out, r, 0, N.D3, { vel: 0.35 });
  marimba(out, r, 0.96, N.D3, { vel: 0.4, tau: 1.5 });
  marimba(out, r, 0.96, N.A3, { vel: 0.3, tau: 1.5 });
  // Wind-chime shimmer over the last note.
  [N.D7, N.A6, N.E7, N.Fs6, N.B6].forEach((f, i) =>
    chime(out, 0.98 + i * 0.07, f, 0.05 - i * 0.006),
  );
  return master(room(out, 0.18), { maxLen: 1.8, fadeOut: 0.45 });
}

function gameOver(): Buf {
  const r = rng(43);
  const out = buf(2);
  // Gentle, resolved descent to the tonic: A4 F#4 E4 D4.
  const fall: [number, number][] = [
    [0, N.A4],
    [0.2, N.Fs4],
    [0.4, N.E4],
    [0.62, N.D4],
  ];
  for (const [t, f] of fall) {
    kalimba(out, r, t, f, { vel: 0.7 });
    marimba(out, r, t + 0.003, f, { vel: 0.35 });
  }
  marimba(out, r, 0.62, N.D3, { vel: 0.4, tau: 1.3 });
  return master(room(out, 0.16), { maxLen: 1.25, fadeOut: 0.35, lowpass: 6000 });
}

/** Order = the order in the preview. */
const RECIPES: Recipe[] = [
  { file: "dice-roll", key: "diceRoll", render: diceRoll },
  { file: "token-step", key: "tokenStep", render: tokenStep },
  { file: "token-select", key: "tokenSelect", render: tokenSelect },
  { file: "turn-change", key: "turnChange", render: turnChange },
  { file: "my-turn", key: "myTurn", render: myTurn },
  { file: "no-moves", key: "noMoves", render: noMoves },
  { file: "token-capture-win", key: "tokenCaptureWin", render: captureWin },
  { file: "token-capture-sad", key: "tokenCaptureSad", render: captureSad },
  { file: "game-start", key: "gameStart", render: gameStart },
  { file: "win", key: "win", render: win },
  { file: "game-over", key: "gameOver", render: gameOver },
];

// ---------------------------------------------------------------------------
// Encode, measure, preview

function ffmpeg(args: string[]): string {
  const p = Bun.spawnSync([FFMPEG, "-hide_banner", "-nostats", ...args], { stderr: "pipe" });
  const err = p.stderr.toString();
  if (p.exitCode !== 0) throw new Error(`ffmpeg ${args.join(" ")}\n${err}`);
  return err;
}

function encode(wavPath: string, oggPath: string, bitrate = "48k"): void {
  ffmpeg(["-y", "-i", wavPath, "-map_metadata", "-1", "-c:a", "libopus", "-b:a", bitrate,
    "-application", "audio", "-ac", "1", oggPath]); // prettier-ignore
}

interface Level {
  duration: number;
  peakDb: number;
  /** Max momentary (400 ms) loudness, LUFS: fair for very short sounds too. */
  mMax: number;
  dc: number;
}

function measure(path: string): Level {
  const log = ffmpeg([
    "-i",
    path,
    "-af",
    "apad=pad_dur=0.5,ebur128=framelog=info,astats",
    "-f",
    "null",
    "-",
  ]);
  const ms = [...log.matchAll(/\bM:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
  const probe = Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "csv=p=0", path]).stdout.toString(); // prettier-ignore
  return {
    duration: Number(probe),
    peakDb: Number(/Peak level dB:\s*(-?[\d.]+)/.exec(log)?.[1]),
    mMax: Math.max(...ms),
    dc: Number(/DC offset:\s*(-?[\d.e-]+)/.exec(log)?.[1]),
  };
}

/** Reads the VOLUME map from use-sound.ts so the preview mirrors the game. */
function volumes(): Record<string, number> {
  const src = readFileSync(USE_SOUND, "utf8");
  const block = /const VOLUME[^{]*\{([^}]*)\}/.exec(src)?.[1] ?? "";
  const def = Number(/DEFAULT_VOLUME\s*=\s*([\d.]+)/.exec(src)?.[1] ?? 0.6);
  const map: Record<string, number> = {};
  for (const m of block.matchAll(/(\w+):\s*([\d.]+)/g)) map[m[1]!] = Number(m[2]);
  return new Proxy(map, { get: (o, k: string) => o[k] ?? def });
}

/** Perceived-level targets (effective max momentary LUFS after VOLUME). */
const TARGET: Record<string, number> = {
  tokenStep: -28, tokenSelect: -25, turnChange: -24, noMoves: -23, diceRoll: -22,
  myTurn: -21, tokenCaptureSad: -21, tokenCaptureWin: -20, gameStart: -20,
  gameOver: -20, win: -19,
}; // prettier-ignore

function main(): void {
  const docs = process.argv.includes("--docs");
  const tmp = mkdtempSync(join(tmpdir(), "ludo-sounds-"));
  const vol = volumes();
  const rendered = new Map<string, Buf>();
  const rows: string[] = [];

  for (const rc of RECIPES) {
    const x = rc.render();
    rendered.set(rc.file, x);
    const w = join(tmp, `${rc.file}.wav`);
    writeFileSync(w, wav(x));
    const ogg = join(OUT_DIR, `${rc.file}.ogg`);
    encode(w, ogg);
    const l = measure(ogg);
    const suggest = Math.min(1, 10 ** ((TARGET[rc.key]! - l.mMax) / 20));
    rows.push(
      [rc.file.padEnd(18), `${l.duration.toFixed(3)}s`, `${(statSync(ogg).size / 1024).toFixed(1)}KB`,
        `peak ${l.peakDb.toFixed(1)}dBFS`, `M-max ${l.mMax.toFixed(1)}LUFS`, `dc ${l.dc}`,
        `vol ${vol[rc.key]} (suggest ${suggest.toFixed(2)})`].join("  "), // prettier-ignore
    );
  }
  console.log(rows.join("\n"));

  if (docs) {
    mkdirSync(DOCS_DIR, { recursive: true });
    // Preview: every sound at its in-game volume, 0.7 s apart; the step as a 6-hop run.
    const gap = Math.round(0.7 * SR);
    const parts: { x: Buf; g: number; at: number }[] = [];
    let at = Math.round(0.2 * SR);
    for (const rc of RECIPES) {
      const x = rendered.get(rc.file)!;
      const g = vol[rc.key]!;
      const hops = rc.file === "token-step" ? 6 : 1;
      for (let h = 0; h < hops; h++) parts.push({ x, g, at: at + Math.round(h * 0.14 * SR) });
      at += Math.round((hops - 1) * 0.14 * SR) + x.length + gap;
    }
    const pv = new Float32Array(at);
    for (const p of parts) for (let i = 0; i < p.x.length; i++) pv[p.at + i]! += p.x[i]! * p.g;
    const g = 10 ** (-1.5 / 20) / peak(pv);
    for (let i = 0; i < pv.length; i++) pv[i]! *= g;
    const pw = join(tmp, "preview.wav");
    writeFileSync(pw, wav(pv));
    encode(pw, join(DOCS_DIR, "preview.ogg"), "64k");

    for (const rc of RECIPES) {
      const ogg = join(OUT_DIR, `${rc.file}.ogg`);
      ffmpeg(["-y", "-i", ogg, "-filter_complex",
        "[0:a]asplit[a][b];[a]showspectrumpic=s=900x300:legend=1:scale=log:color=viridis:fscale=lin,scale=1100:-1[s];" +
        "[b]showwavespic=s=1100x200:colors=#2e9f5b:scale=lin[w];[s][w]vstack",
        "-frames:v", "1", join(DOCS_DIR, `${rc.file}.png`)]); // prettier-ignore
    }
  }
  rmSync(tmp, { recursive: true, force: true });
}

main();
