#!/usr/bin/env bun
/**
 * Builds every pack's dice-roll.ogg so each impact falls on DICE_HITS_MS, the
 * same timeline the dice animation follows.
 *
 *   bun scripts/sounds/build-dice-roll.ts          build the four files
 *   bun scripts/sounds/build-dice-roll.ts --check  measure the built files
 *
 * Only real recordings: the script finds single impacts ("grains") in a pack's
 * die recording, cuts them, and places a different grain on each hit time.
 * Processing is limited to cut, fade, gain, one high-pass (and a low-pass in
 * the packs that already had one), loudness and Opus encoding. See
 * sfx/SOUND_STYLE.md and docs/development.md ("Sounds").
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { DICE_HITS_MS } from "../../packages/shared/src/constants/rules";

const ROOT = resolve(import.meta.dir, "../..");
const RATE = 48_000;
const PNG_DIR = "/tmp/dice-sfx";

// Hit gains: the first four fall like real bounces, the landing is firmer.
const GAINS = [1.0, 0.7, 0.5, 0.38, 0.55];
const REF_LEVEL = 0.1; // grain RMS before gain; loudnorm sets the final level
const PREROLL_MS = 4; // grain starts this long before its onset
// Shortest usable grain. Dense recordings need the lower steps to give 5 grains.
const MIN_TAIL_STEPS_MS = [40, 30, 22];
// Longest onset-to-peak time of a grain: sharp first, soft lead-ins only if a recording has too few sharp hits.
const MAX_ATTACK_STEPS_MS = [8, 14];
const MIN_PEAK_DB = -20; // grains quieter than this (vs the file's loudest) are not used
const MAX_TAIL_MS = 150;
const TOTAL_MS = 740; // final length, <= 750
const END_FADE_MS = 60;
const TARGET_LUFS = -29;
const TARGET_TP = -4.5; // per-turn sounds stay at about -4.5 dBFS or lower (SOUND_STYLE.md)
const MAX_OFF_MS = 15; // --check tolerance
const WIN_MS = Number(process.env.WIN ?? 5);
const LOOK_MS = Number(process.env.LOOK ?? 10);
const RISE_DB = Number(process.env.RISE ?? 6);

interface Pack {
  name: string;
  /** Recordings under sfx/packs/<name>/sources/. The first is the die; the rest only fill a gap. */
  sources: string[];
  highpass?: number;
  lowpass?: number;
}

const PACKS: Pack[] = [
  { name: "cinematic", sources: ["die-throw.wav"], highpass: 120, lowpass: 3500 },
  // warm-cozy stays trim/fade/level only (SOUND_STYLE.md): no filter.
  { name: "warm-cozy", sources: ["die-roll.wav", "knock-firm.wav", "knock-light.wav"] },
  { name: "playful", sources: ["dice-629982.wav"], highpass: 120, lowpass: 3200 },
  { name: "garden", sources: ["dice-roll_558204.wav"], highpass: 100 },
];

// ---------------------------------------------------------------- audio utils

function run(cmd: string, args: string[], input?: Buffer) {
  const r = spawnSync(cmd, args, { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr?.toString().slice(-600)}`);
  return r;
}

/** Decode any audio file to mono float samples at 48 kHz. */
function decode(file: string, filter = "anull"): Float32Array {
  const r = run("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-af",
    filter,
    "-f",
    "f32le",
    "-ac",
    "1",
    "-ar",
    String(RATE),
    "-",
  ]);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

const db = (v: number) => 20 * Math.log10(v + 1e-9);

/**
 * Onsets in samples. A 5 ms RMS envelope (1 ms hop) must rise 6 dB over the
 * quietest point of the previous 10 ms and be above -55 dBFS; then the onset
 * is refined to the first sample of the rise that reaches 20 % of the local
 * peak. At least 25 ms between onsets.
 */
function detectOnsets(x: Float32Array): number[] {
  const hop = RATE / 1000;
  const win = WIN_MS * hop;
  const frames = Math.floor((x.length - win) / hop);
  const env = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    // Window ends 2 ms after the frame time, so a rise shows up on time.
    const a = Math.max(0, i * hop + 2 * hop - win);
    for (let j = a; j < a + win && j < x.length; j++) s += x[j] * x[j];
    env[i] = db(Math.sqrt(s / win));
  }
  const onsets: number[] = [];
  let last = -1e9;
  for (let i = 1; i < frames; i++) {
    let lo = 1e9;
    for (let k = Math.max(0, i - LOOK_MS); k < i; k++) lo = Math.min(lo, env[k]);
    if (env[i] < -55 || env[i] - lo < RISE_DB) continue;
    const t = i * hop;
    if (t - last < 25 * hop) continue;
    // Refine: local peak in the next 12 ms, walk back to 20 % of it.
    let peak = 0;
    let pk = t;
    for (let j = Math.max(0, t - 10 * hop); j < Math.min(x.length, t + 12 * hop); j++) {
      if (Math.abs(x[j]) > peak) {
        peak = Math.abs(x[j]);
        pk = j;
      }
    }
    let on = pk;
    for (let j = Math.max(0, t - 12 * hop); j <= pk; j++) {
      if (Math.abs(x[j]) >= 0.2 * peak) {
        on = j;
        break;
      }
    }
    onsets.push(on);
    last = on;
  }
  return onsets;
}

// ------------------------------------------------------------------- grains

interface Grain {
  source: string;
  /** Onset in the source file, ms. */
  onsetMs: number;
  /** Length from onset to the cut, ms. */
  tailMs: number;
  /** Time from onset to peak, ms. */
  attackMs: number;
  /** Peak of the first 25 ms, linear (used only to skip quiet grains). */
  peak: number;
  /** RMS of the first 20 ms, linear: the level that the hit gain scales. */
  level: number;
  /** Zero crossings per ms in the first 25 ms: lower means more body. */
  zcr: number;
  /** Quietest 10 ms in the 30 ms before onset vs peak, dB (isolation). */
  rise: number;
}

function findGrains(source: string, x: Float32Array, minTail: number, maxAttack: number): Grain[] {
  const on = detectOnsets(x);
  const grains: Grain[] = [];
  let loudest = 0;
  for (let j = 0; j < x.length; j++) loudest = Math.max(loudest, Math.abs(x[j]));
  for (let n = 0; n < on.length; n++) {
    const o = on[n];
    const nextGap = n + 1 < on.length ? (on[n + 1] - o) / (RATE / 1000) - 2 : 1e9;
    const tail = Math.min(MAX_TAIL_MS, nextGap, (x.length - o) / (RATE / 1000));
    if (tail < minTail) continue;
    // A real impact peaks right at its onset; a soft lead-in (peak later) would
    // put the main hit off the timeline.
    let peak = 0;
    let at = o;
    for (let j = o; j < Math.min(x.length, o + 0.025 * RATE); j++) {
      if (Math.abs(x[j]) > peak) {
        peak = Math.abs(x[j]);
        at = j;
      }
    }
    if ((at - o) / (RATE / 1000) > maxAttack) continue;
    let sq = 0;
    const lend = Math.min(x.length, o + 0.02 * RATE);
    for (let j = o; j < lend; j++) sq += x[j] * x[j];
    const level = Math.sqrt(sq / (lend - o));
    let zc = 0;
    const end = Math.min(x.length - 1, o + 0.025 * RATE);
    for (let j = o + 1; j < end; j++) if (x[j] * x[j - 1] < 0) zc++;
    let pre = 0;
    const a = Math.max(0, o - 0.03 * RATE);
    for (let j = a; j < o; j++) pre = Math.max(pre, Math.abs(x[j]));
    if (db(peak) - db(loudest) < MIN_PEAK_DB) continue;
    grains.push({
      source,
      onsetMs: o / (RATE / 1000),
      tailMs: tail,
      attackMs: (at - o) / (RATE / 1000),
      peak,
      level,
      zcr: zc / 25,
      rise: db(peak) - db(pre),
    });
  }
  return grains;
}

/**
 * Pick one grain per hit: the strongest first, then by strength, so the bounces
 * fall away; the landing gets the grain with the most body (lowest zero-crossing
 * rate). Every hit has a different grain.
 */
function pick(grains: Grain[], count: number): Grain[] {
  const pool = [...grains].sort((a, b) => score(b) - score(a)).slice(0, count + 3);
  if (pool.length < count) throw new Error(`only ${pool.length} usable grains, need ${count}`);
  // Landing: most body among the grains with a real tail; else among all.
  const ringing = pool.filter((g) => g.tailMs >= 80 && g.attackMs <= 8);
  const landing = [...(ringing.length ? ringing : pool)].sort((a, b) => a.zcr - b.zcr)[0];
  const rest = pool.filter((g) => g !== landing);
  return [...rest.slice(0, count - 1), landing];
}
const score = (g: Grain) => db(g.peak) + Math.min(g.tailMs, 100) / 10 + Math.min(g.rise, 30) / 3;

// -------------------------------------------------------------------- build

function sourcePath(pack: Pack, file: string) {
  return join(ROOT, "sfx/packs", pack.name, "sources", file);
}

function filterOf(pack: Pack) {
  return (
    [
      pack.highpass ? `highpass=f=${pack.highpass}` : "",
      pack.lowpass ? `lowpass=f=${pack.lowpass}` : "",
    ]
      .filter(Boolean)
      .join(",") || "anull"
  );
}

function build(pack: Pack, tmp: string) {
  // The pack's filter runs on every grain, so levels are measured after it.
  const filter = filterOf(pack);
  let grains: Grain[] = [];
  for (const source of pack.sources) {
    const x = decode(sourcePath(pack, source), filter);
    const steps = MAX_ATTACK_STEPS_MS.flatMap((a) => MIN_TAIL_STEPS_MS.map((t) => [t, a]));
    for (const [minTail, maxAttack] of steps) {
      const found = findGrains(source, x, minTail, maxAttack);
      if (
        grains.length + found.length >= DICE_HITS_MS.length ||
        (minTail === steps.at(-1)![0] && maxAttack === steps.at(-1)![1])
      ) {
        grains = grains.concat(found);
        break;
      }
    }
    if (grains.length >= DICE_HITS_MS.length) break;
  }
  if (process.env.DEBUG)
    console.log(
      pack.name,
      grains
        .map(
          (g) =>
            `${g.source}@${g.onsetMs.toFixed(0)}(t${g.tailMs.toFixed(0)},a${g.attackMs.toFixed(0)},${db(g.peak).toFixed(0)}dB,z${g.zcr.toFixed(1)})`,
        )
        .join(" "),
    );
  const chosen = pick(grains, DICE_HITS_MS.length);

  // One filter chain per grain, then mix. Grain k starts PREROLL_MS before its
  // onset and is delayed so that its onset lands on DICE_HITS_MS[k].
  const inputs: string[] = [];
  const parts: string[] = [];
  const labels: string[] = [];
  chosen.forEach((g, k) => {
    const idx = k;
    inputs.push("-i", sourcePath(pack, g.source));
    const start = (g.onsetMs - PREROLL_MS) / 1000;
    const length = (PREROLL_MS + g.tailMs) / 1000;
    const fadeOut = Math.min(0.04, length / 2);
    const delay = DICE_HITS_MS[k] - PREROLL_MS;
    const vol = (GAINS[k] * REF_LEVEL) / g.level;
    parts.push(
      `[${idx}:a]${filter},atrim=start=${start.toFixed(6)}:duration=${length.toFixed(6)},asetpts=PTS-STARTPTS,` +
        `afade=t=in:d=0.001,afade=t=out:st=${(length - fadeOut).toFixed(6)}:d=${fadeOut.toFixed(6)},` +
        `volume=${vol.toFixed(6)},adelay=${delay.toFixed(3)}:all=1[g${k}]`,
    );
    labels.push(`[g${k}]`);
  });
  const total = TOTAL_MS / 1000;
  // Mix at the source rate, then resample (amix drops tails when branches are resampled).
  const master = [
    `aresample=${RATE}`,
    `apad=whole_dur=${total}`,
    `atrim=end=${total}`,
    `afade=t=out:st=${total - END_FADE_MS / 1000}:d=${END_FADE_MS / 1000}`,
  ].filter(Boolean);
  const mix = `${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=longest,${master.join(",")}`;
  const graph = `${parts.join(";")};${mix}[m]`;

  const pre = join(tmp, `${pack.name}-pre.wav`);
  run("ffmpeg", [
    "-v",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    graph,
    "-map",
    "[m]",
    "-ac",
    "1",
    "-ar",
    String(RATE),
    "-c:a",
    "pcm_f32le",
    pre,
  ]);

  // Two-pass loudnorm.
  const ln = `I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=11`;
  const p1 = run("ffmpeg", [
    "-hide_banner",
    "-nostats",
    "-i",
    pre,
    "-af",
    `loudnorm=${ln}:print_format=json`,
    "-f",
    "null",
    "-",
  ]);
  const m = JSON.parse(p1.stderr.toString().match(/\{[^{}]*"input_i"[^{}]*\}/)![0]);
  const pass2 =
    `loudnorm=${ln}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
    `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=${RATE}`;
  const out = join(ROOT, "apps/client/public/sounds", pack.name, "dice-roll.ogg");
  run("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    pre,
    "-af",
    pass2,
    "-c:a",
    "libopus",
    "-b:a",
    "64k",
    "-ac",
    "1",
    "-ar",
    "48000",
    "-map_metadata",
    "-1",
    out,
  ]);

  console.log(`${pack.name}: ${out.replace(ROOT + "/", "")}`);
  chosen.forEach((g, k) =>
    console.log(
      `  hit ${DICE_HITS_MS[k]} ms <- ${g.source} grain @${g.onsetMs.toFixed(0)} ms (tail ${g.tailMs.toFixed(0)} ms, gain ${GAINS[k]})`,
    ),
  );
}

// -------------------------------------------------------------------- check

function measure(file: string) {
  const r = run("ffmpeg", [
    "-hide_banner",
    "-nostats",
    "-i",
    file,
    "-af",
    "loudnorm=I=-29:TP=-1:print_format=json",
    "-f",
    "null",
    "-",
  ]);
  const m = JSON.parse(r.stderr.toString().match(/\{[^{}]*"input_i"[^{}]*\}/)![0]);
  return { lufs: Number(m.input_i), tp: Number(m.input_tp) };
}

function check(): boolean {
  mkdirSync(PNG_DIR, { recursive: true });
  let ok = true;
  for (const pack of PACKS) {
    const file = join(ROOT, "apps/client/public/sounds", pack.name, "dice-roll.ogg");
    if (!existsSync(file)) {
      console.log(`${pack.name}: missing ${file}`);
      ok = false;
      continue;
    }
    const x = decode(file);
    const found = detectOnsets(x).map((o) => o / (RATE / 1000));
    const { lufs, tp } = measure(file);
    const lengthMs = (x.length / RATE) * 1000;
    const rows = DICE_HITS_MS.map((hit) => {
      const near = found.reduce(
        (b, f) => (Math.abs(f - hit) < Math.abs(b - hit) ? f : b),
        Infinity,
      );
      const off = near - hit;
      return { hit, near, off, bad: !Number.isFinite(near) || Math.abs(off) > MAX_OFF_MS };
    });
    const extra = found.filter((f) => rows.every((r) => Math.abs(f - r.near) > 1e-6));
    console.log(
      `${pack.name}: length ${lengthMs.toFixed(0)} ms, ${lufs.toFixed(1)} LUFS, true peak ${tp.toFixed(1)} dBTP`,
    );
    for (const r of rows)
      console.log(
        `  hit ${String(r.hit).padStart(3)} ms  onset ${r.near.toFixed(1).padStart(6)} ms  off ${(r.off >= 0 ? "+" : "") + r.off.toFixed(1)} ms${r.bad ? "  FAIL" : ""}`,
      );
    if (extra.length)
      console.log(`  other onsets: ${extra.map((e) => e.toFixed(0)).join(", ")} ms`);
    if (rows.some((r) => r.bad)) ok = false;
    if (lengthMs > 750) {
      console.log("  FAIL: longer than 0.75 s");
      ok = false;
    }
    if (tp > -1) {
      console.log("  FAIL: true peak above -1 dBFS");
      ok = false;
    }
    if (Math.abs(lufs - TARGET_LUFS) > 1) {
      console.log(`  FAIL: not within 1 LU of ${TARGET_LUFS} LUFS`);
      ok = false;
    }
    // Waveform on white, a red line at every hit time.
    const lines = DICE_HITS_MS.map(
      (h) => `drawbox=x=${Math.round((h / lengthMs) * 1200)}:y=0:w=1:h=200:color=red`,
    ).join(",");
    run("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      file,
      "-filter_complex",
      `[0:a]showwavespic=s=1200x200:colors=0x1060c0[w];color=c=white:s=1200x200[bg];[bg][w]overlay=format=auto,${lines},format=rgb24`,
      "-frames:v",
      "1",
      join(PNG_DIR, `${pack.name}.png`),
    ]);
  }
  console.log(ok ? "OK" : "FAILED");
  return ok;
}

if (process.env.ONSETS) {
  for (const f of process.env.ONSETS.split(","))
    console.log(
      f,
      detectOnsets(decode(f))
        .map((o) => (o / 48).toFixed(0))
        .join(" "),
    );
} else if (process.argv.includes("--check")) {
  process.exit(check() ? 0 : 1);
} else {
  const tmp = mkdtempSync(join(tmpdir(), "dice-roll-"));
  try {
    for (const pack of PACKS) build(pack, tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
