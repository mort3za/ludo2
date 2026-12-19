/**
 * Tiny offline synth for the game sounds: modal partials (sines with
 * exponential decay), filtered noise bursts, a small shared room reverb and
 * mastering. No dependencies; everything is plain Float32Array maths.
 */

export const SR = 48000;

export type Buf = Float32Array;

export function buf(seconds: number): Buf {
  return new Float32Array(Math.ceil(seconds * SR));
}

/** Seeded PRNG (mulberry32) so every run writes the same files. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Equal-tempered frequency of a MIDI note number (A4 = 69 = 440 Hz). */
export function midi(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

/** Partials above this are dropped: they only add hash on small speakers. */
const MAX_PARTIAL_HZ = 11000;

/** One decaying sine (a "mode"): amp * e^(-t/tau), with a raised-cosine attack. */
export function addMode(
  out: Buf,
  t0: number,
  freq: number,
  amp: number,
  tau: number,
  attack = 0.001,
): void {
  if (freq >= MAX_PARTIAL_HZ || amp <= 0) return;
  const start = Math.round(t0 * SR);
  const len = Math.min(out.length - start, Math.ceil(tau * 8 * SR));
  const w = (2 * Math.PI * freq) / SR;
  const att = Math.max(1, attack * SR);
  const k = Math.exp(-1 / (tau * SR));
  let env = amp;
  for (let i = 0; i < len; i++) {
    const a = i < att ? 0.5 - 0.5 * Math.cos((Math.PI * i) / att) : 1;
    out[start + i]! += env * a * Math.sin(w * i);
    env *= k;
  }
}

// ---------------------------------------------------------------------------
// Filters (RBJ biquads)

type FilterType = "lowpass" | "highpass" | "bandpass";

export function biquad(x: Buf, type: FilterType, freq: number, q = 0.707): Buf {
  const w0 = (2 * Math.PI * Math.min(freq, SR * 0.45)) / SR;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = b0;
  } else if (type === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = b0;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!;
    const y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    x[i] = y0;
  }
  return x;
}

/** A filtered noise burst with an exponential decay — clicks, mallets, dice. */
export function addNoise(
  out: Buf,
  r: () => number,
  t0: number,
  amp: number,
  tau: number,
  type: FilterType,
  freq: number,
  q = 1,
): void {
  const n = Math.ceil(tau * 8 * SR);
  const seg = new Float32Array(n);
  const att = 0.0003 * SR;
  const k = Math.exp(-1 / (tau * SR));
  let env = 1;
  for (let i = 0; i < n; i++) {
    const a = i < att ? i / att : 1;
    seg[i] = (r() * 2 - 1) * env * a;
    env *= k;
  }
  biquad(seg, type, freq, q);
  // A band-pass loses level as Q grows; keep `amp` roughly "peak-ish".
  const gain = type === "bandpass" ? amp * Math.sqrt(q) * 1.6 : amp;
  const start = Math.round(t0 * SR);
  for (let i = 0; i < n && start + i < out.length; i++) out[start + i]! += seg[i]! * gain;
}

// ---------------------------------------------------------------------------
// Instruments

export interface Voice {
  vel?: number;
  /** Multiplies every decay time; < 1 gives a damped "dead stroke". */
  tau?: number;
}

/**
 * Marimba bar: fundamental + the tuned ~4x and ~10x partials (they die much
 * faster), plus a short soft-mallet thump.
 */
export function marimba(out: Buf, r: () => number, t: number, f: number, v: Voice = {}): void {
  const vel = v.vel ?? 1;
  const tau = Math.min(0.9, Math.max(0.12, 0.42 * (330 / f) ** 0.7)) * (v.tau ?? 1);
  addMode(out, t, f, vel, tau, 0.0012);
  addMode(out, t, f * 3.97, vel * 0.3 * vel, tau * 0.28, 0.0008);
  addMode(out, t, f * 9.85, vel * 0.06 * vel, tau * 0.1, 0.0006);
  addNoise(out, r, t, vel * 0.1, 0.004, "bandpass", Math.min(f * 5, 3200), 1.2);
}

/**
 * Kalimba tine: a round fundamental with weak inharmonic overtones (cantilever
 * ratios 6.27 and 17.55), a hint of octave and a soft thumb pluck.
 */
export function kalimba(out: Buf, r: () => number, t: number, f: number, v: Voice = {}): void {
  const vel = v.vel ?? 1;
  const tau = Math.min(1.1, Math.max(0.25, 0.6 * (440 / f) ** 0.4)) * (v.tau ?? 1);
  addMode(out, t, f, vel, tau, 0.0025);
  addMode(out, t, f * 2.0, vel * 0.07, tau * 0.45, 0.0025);
  addMode(out, t, f * 6.27, vel * 0.09, 0.05, 0.0015);
  addMode(out, t, f * 17.55, vel * 0.02, 0.015, 0.001);
  addNoise(out, r, t, vel * 0.04, 0.0025, "bandpass", 2400, 2);
}

/**
 * Small wind-chime rod: free-bar partials (1, 2.76, 5.40), long decay, a soft
 * attack and a second, slightly detuned copy so it shimmers.
 */
export function chime(out: Buf, t: number, f: number, vel = 1): void {
  for (const [detune, a] of [
    [1, 1],
    [1.0023, 0.6],
  ] as const) {
    addMode(out, t, f * detune, vel * a, 1.3, 0.004);
    addMode(out, t, f * 2.76 * detune, vel * a * 0.28, 0.5, 0.003);
    addMode(out, t, f * 5.4 * detune, vel * a * 0.08, 0.2, 0.002);
  }
}

// ---------------------------------------------------------------------------
// Room and mastering

/**
 * Small, warm room (Freeverb topology, shortened): 4 damped combs into 2
 * allpasses. Same settings for every sound so they read as one family; only
 * the wet mix changes. Returns a new buffer `tail` seconds longer.
 */
export function room(x: Buf, mix: number, tail = 0.45): Buf {
  const out = new Float32Array(x.length + Math.ceil(tail * SR));
  out.set(x);
  if (mix <= 0) return out;
  const input = biquad(Float32Array.from(out), "lowpass", 4500);
  const scale = (SR / 44100) * 0.55;
  const wet = new Float32Array(out.length);
  for (const d of [1116, 1188, 1277, 1356]) {
    const len = Math.round(d * scale);
    const line = new Float32Array(len);
    let idx = 0;
    let lp = 0;
    for (let i = 0; i < out.length; i++) {
      const y = line[idx]!;
      lp = y * 0.65 + lp * 0.35; // damping
      line[idx] = input[i]! + lp * 0.74;
      idx = (idx + 1) % len;
      wet[i]! += y * 0.25;
    }
  }
  for (const d of [556, 441]) {
    const len = Math.round(d * scale);
    const line = new Float32Array(len);
    let idx = 0;
    for (let i = 0; i < out.length; i++) {
      const b = line[idx]!;
      const v = wet[i]!;
      line[idx] = v + b * 0.5;
      wet[i] = b - v * 0.5;
      idx = (idx + 1) % len;
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! += wet[i]! * mix;
  return out;
}

export function peak(x: Buf): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]!));
  return p;
}

export interface MasterOptions {
  /** Hard cap on the length, in seconds. */
  maxLen: number;
  /** Raised-cosine fade at the very end, in seconds. */
  fadeOut: number;
  /** Final low-pass corner (warmth); default 9 kHz. */
  lowpass?: number;
  /** Target sample peak in dBFS. */
  peakDb?: number;
}

/**
 * High-pass (no DC / rumble), low-pass, trim the silent tail, fade in/out
 * (no clicks) and normalize the peak. The sound starts at sample 0.
 */
export function master(x: Buf, o: MasterOptions): Buf {
  biquad(x, "highpass", 40);
  // Two passes = 24 dB/oct, so clicks keep their body but lose the hash.
  biquad(x, "lowpass", o.lowpass ?? 9000);
  biquad(x, "lowpass", o.lowpass ?? 9000);

  const p = peak(x);
  const floor = p * 10 ** (-60 / 20);
  let end = x.length - 1;
  while (end > 0 && Math.abs(x[end]!) < floor) end--;
  const len = Math.min(end + Math.round(0.01 * SR), Math.round(o.maxLen * SR), x.length);
  const y = x.slice(0, len);

  let mean = 0;
  for (let i = 0; i < len; i++) mean += y[i]!;
  mean /= len;
  for (let i = 0; i < len; i++) y[i]! -= mean;

  const fin = Math.round(0.0015 * SR);
  for (let i = 0; i < fin; i++) y[i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fin);
  const fout = Math.min(len, Math.round(o.fadeOut * SR));
  for (let i = 0; i < fout; i++) y[len - 1 - i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fout);

  const g = 10 ** ((o.peakDb ?? -2) / 20) / peak(y);
  for (let i = 0; i < len; i++) y[i]! *= g;
  return y;
}

/** Mono 32-bit float WAV. */
export function wav(x: Buf): Uint8Array {
  const data = x.length * 4;
  const b = new ArrayBuffer(44 + data);
  const v = new DataView(b);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 3, true); // IEEE float
  v.setUint16(22, 1, true);
  v.setUint32(24, SR, true);
  v.setUint32(28, SR * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 32, true);
  str(36, "data");
  v.setUint32(40, data, true);
  for (let i = 0; i < x.length; i++) v.setFloat32(44 + i * 4, x[i]!, true);
  return new Uint8Array(b);
}
