/**
 * Match-screen performance benchmark.
 *
 *   bun scripts/perf/match-perf.ts --dist <dist dir> --out <result.json> [--runs 3] [--sizes 4,8] [--save-traces <dir>]
 *   bun scripts/perf/match-perf.ts --dist <dist dir> --shots <png prefix>   (sanity screenshots only)
 *
 * Serves a production build, opens /match/PERF01 in a throttled mobile-like headless
 * Chromium and plays a scripted game through a mocked WebSocket. No DOM selectors are
 * used, so the same harness measures the old and the redesigned client.
 *
 * Every run is done in two passes, so the probes do not distort each other:
 *  - "trace" pass:  CDP Performance metrics + a Chrome trace (CPU, paint, layout).
 *  - "frames" pass: a requestAnimationFrame recorder (frame pacing) and nothing else.
 *    A rAF loop keeps the frame pipeline busy every vsync and tracing slows frames,
 *    so neither is active while the other one measures.
 */
import { chromium, type Browser, type CDPSession, type Page } from "@playwright/test";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  COLOR_PRIORITY,
  DEFAULT_GAME_OPTIONS,
  TIMINGS,
  entrySquare,
  legalMoves,
  parseCell,
  startSquare,
  stepPath,
  track,
  type GameState,
  type ServerMessage,
} from "../../packages/shared/src/index.ts";

// ---------- CLI ----------
const args = new Map<string, string>();
for (let i = 2; i < Bun.argv.length; i += 2)
  args.set(Bun.argv[i]!.replace(/^--/, ""), Bun.argv[i + 1]!);
const DIST = resolve(args.get("dist") ?? "");
const OUT = args.get("out");
const SHOTS = args.get("shots");
const RUNS = Number(args.get("runs") ?? 3);
const SIZES = (args.get("sizes") ?? "4,8").split(",").map(Number);
/** Optional folder for the raw traces (open them in DevTools > Performance). */
const SAVE_TRACES = args.get("save-traces");
if (!existsSync(join(DIST, "index.html")) || (!OUT && !SHOTS)) {
  console.error(
    "usage: bun scripts/perf/match-perf.ts --dist <dir> (--out <json> | --shots <prefix>) [--runs 3] [--sizes 4,8]",
  );
  process.exit(1);
}

const PLAYER_ID = "perf-me";
const TURNS = 24;
const IDLE_MS = 10_000;
const VALUE_CYCLE = [3, 4, 5, 2, 6, 1];
const TRACE_CATEGORIES = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "toplevel",
];
/** Renderer pipeline events reported as count + total ms. */
const PIPELINE_EVENTS = [
  "Paint",
  "UpdateLayoutTree",
  "Layout",
  "PrePaint",
  "Layerize",
  "UpdateLayer",
  "RasterTask",
];

/** Columns of the stdout table. */
const TABLE_KEYS = [
  "perf.TaskDuration",
  "perf.ScriptDuration",
  "perf.LayoutDuration",
  "perf.RecalcStyleDuration",
  "busy.rendererMain",
  "busy.renderer",
  "busy.gpu",
  "busy.browser",
  "busy.total",
  "cpu.total",
  "DrawFrame.perS",
  "BeginMainThreadFrame.perS",
  "Paint.perS",
  "Paint.msPerS",
  "RasterTask.msPerS",
  "frames.fps",
  "frames.p95",
  "frames.p99",
  "frames.max",
  "frames.over25",
  "frames.over50",
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type Metrics = Record<string, number>;
type Mode = "trace" | "frames" | "shots";

// ---------- Static server (SPA fallback) ----------
function serveDist() {
  return Bun.serve({
    port: 0,
    fetch(req) {
      const path = decodeURIComponent(new URL(req.url).pathname);
      const file = join(DIST, path);
      if (file.startsWith(DIST) && existsSync(file) && statSync(file).isFile())
        return new Response(Bun.file(file));
      return new Response(Bun.file(join(DIST, "index.html")));
    },
  });
}

// ---------- Scenario state ----------
function initialState(S: number): GameState {
  const seats = Array.from({ length: S }, (_, k) => {
    const index = k + 1;
    const isBot = index !== 1 && index % 2 === 1;
    return {
      index,
      state: "active" as const,
      color: COLOR_PRIORITY[k]!,
      playerId: index === 1 ? PLAYER_ID : isBot ? null : `perf-p${index}`,
      isBot,
      ...(isBot ? { personality: "sprinter" as const } : {}),
      name: index === 1 ? "Me" : isBot ? `Bot ${index}` : `Player ${index}`,
    };
  });
  const tokens = seats.flatMap(({ index: si, color }) => {
    const base = (si - 1) * 11;
    // Seat 2 has a wall: both of its track tokens share one cell.
    const second = si === 2 ? base + 3 : base + 7;
    return [
      { id: `${si}-1`, color, cell: track(base + 3) },
      { id: `${si}-2`, color, cell: track(second) },
      { id: `${si}-3`, color, cell: `Y/${si}/3` },
      { id: `${si}-4`, color, cell: `H/${si}/2` },
    ];
  });
  return {
    gameId: "perf-game",
    status: "rolling",
    seats,
    tokens,
    activeSeat: 2,
    diceValue: null,
    consecutiveSixes: 0,
    standings: [],
    options: { ...DEFAULT_GAME_OPTIONS, wallEnabled: true },
  };
}

function legalFor(state: GameState, seat: number, value: number) {
  const color = state.seats[seat - 1]!.color;
  const own = state.tokens.filter((t) => t.color === color);
  const { wallEnabled, startGuardEnabled } = state.options;
  return legalMoves(
    own,
    value,
    seat,
    state.seats.length,
    state.tokens,
    wallEnabled,
    startGuardEnabled,
  );
}

/** A simple non-capturing, track-only move for `seat`, preferring the token furthest behind. */
function pickMove(state: GameState, seat: number, value: number) {
  const S = state.seats.length;
  const color = state.seats[seat - 1]!.color;
  const startIdx = Number(startSquare(seat, S).slice(2));
  const progress = (cell: string) => (Number(cell.slice(2)) - startIdx + S * 11) % (S * 11);
  const candidates = legalFor(state, seat, value)
    .filter((m) => parseCell(m.from).kind === "track")
    .map((m) => ({ ...m, path: stepPath(m.from, value, seat, S) }))
    .filter((m) => m.path.every((c) => c.startsWith("T/")) && m.from !== entrySquare(seat, S))
    .filter((m) => !state.tokens.some((t) => t.cell === m.to && t.color !== color));
  candidates.sort((a, b) => progress(a.from) - progress(b.from));
  return candidates[0];
}

// ---------- One run ----------
async function runOnce(
  browser: Browser,
  origin: string,
  S: number,
  mode: Mode,
  run = 0,
  shotPrefix?: string,
) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: "en-US",
    colorScheme: "light",
    serviceWorkers: "block",
  });
  try {
    await context.addInitScript(
      ([token, id]) => {
        sessionStorage.setItem("ludo_token", token!);
        sessionStorage.setItem("ludo_player", id!);
        // Muted: headless Chromium's audio clock never advances, so a sound
        // never ends and the audio service stays busy for the whole run — a
        // test artifact that would hide the rendering numbers.
        localStorage.setItem("ludo:sound-muted", "1");
      },
      ["perf-fake-token", PLAYER_ID],
    );
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Performance.enable");

    // Mocked game server: the harness owns the state and pushes messages.
    const state = initialState(S);
    let sendToClient: (msg: ServerMessage) => void = () => {};
    await page.routeWebSocket(/\/ws\//, (ws) => {
      sendToClient = (msg) => ws.send(JSON.stringify(msg));
      sendToClient({ type: "state", state: structuredClone(state) });
    });
    await page.goto(`${origin}/match/PERF01`);
    await sleep(2500); // settle, not measured

    const browserCdp = await browser.newBrowserCDPSession();
    const result: Record<string, Metrics> = {};
    const turn = (seat: number, deadlineIn: number) => {
      const now = Date.now();
      state.activeSeat = seat;
      sendToClient({ type: "turn", seat, deadline: now + deadlineIn, serverNow: now });
    };

    // Phase "moves": other seats roll and move, paced like the real server.
    result.moves = await measure(
      mode,
      `S${S}-run${run + 1}-moves`,
      page,
      cdp,
      browserCdp,
      async () => {
        let cycle = 0;
        for (let i = 0; i < TURNS; i++) {
          const seat = state.activeSeat;
          let value = VALUE_CYCLE[cycle++ % VALUE_CYCLE.length]!;
          let move = pickMove(state, seat, value);
          for (let tries = 0; !move && tries < VALUE_CYCLE.length; tries++) {
            value = VALUE_CYCLE[cycle++ % VALUE_CYCLE.length]!;
            move = pickMove(state, seat, value);
          }
          sendToClient({ type: "rolled", seat, value });
          await sleep(TIMINGS.diceReveal + TIMINGS.diceShow);
          if (move) {
            state.tokens.find((t) => t.id === move.tokenId)!.cell = move.to;
            sendToClient({ type: "moved", tokenId: move.tokenId, to: move.to, path: move.path });
            if (shotPrefix && i === Math.floor(TURNS / 2)) {
              await sleep(TIMINGS.tokenStep);
              await page.screenshot({ path: `${shotPrefix}-moves${S === 4 ? "" : `-s${S}`}.png` });
            }
            await sleep(move.path.length * TIMINGS.tokenStep + 120);
          }
          let next = (seat % S) + 1;
          if (next === 1) next = 2; // never my turn in this phase
          turn(next, TIMINGS.turnTimeout);
          await sleep(TIMINGS.turnPass + 50);
        }
      },
    );

    // Phase "idle-my-turn": my turn, dice rolled, tappable tokens, running timer.
    turn(1, 30_000);
    await sleep(TIMINGS.turnPass);
    const myValue = [4, 3, 5, 2, 1, 6].find((v) => legalFor(state, 1, v).length >= 2) ?? 6;
    sendToClient({ type: "rolled", seat: 1, value: myValue });
    await sleep(TIMINGS.diceReveal + TIMINGS.diceShow + 200);
    if (shotPrefix)
      await page.screenshot({ path: `${shotPrefix}-idle${S === 4 ? "" : `-s${S}`}.png` });
    result.idle = await measure(mode, `S${S}-run${run + 1}-idle`, page, cdp, browserCdp, () =>
      sleep(IDLE_MS),
    );
    await browserCdp.detach();
    return result;
  } finally {
    await context.close();
  }
}

// ---------- Probes ----------
async function measure(
  mode: Mode,
  label: string,
  page: Page,
  cdp: CDPSession,
  browserCdp: CDPSession,
  phase: () => Promise<void>,
) {
  if (mode === "shots") {
    await phase();
    return {};
  }
  if (mode === "frames") {
    await page.evaluate(() => {
      const w = window as unknown as { __frames: number[]; __rec: boolean };
      w.__frames = [];
      w.__rec = true;
      const loop = (t: number) => {
        if (!w.__rec) return;
        w.__frames.push(t);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const t0 = Date.now();
    await phase();
    const seconds = (Date.now() - t0) / 1000;
    const frames = await page.evaluate(() => {
      const w = window as unknown as { __frames: number[]; __rec: boolean };
      w.__rec = false;
      return w.__frames;
    });
    return frameStats(frames, seconds);
  }

  const before = await perfMetrics(cdp);
  const traceDone = new Promise<string>((r) =>
    browserCdp.once("Tracing.tracingComplete", (e) => r(e.stream!)),
  );
  await browserCdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    traceConfig: { includedCategories: TRACE_CATEGORIES, excludedCategories: ["*"] },
  });
  const t0 = Date.now();
  await phase();
  const seconds = (Date.now() - t0) / 1000;
  await browserCdp.send("Tracing.end");
  const after = await perfMetrics(cdp);
  const events = await readTrace(browserCdp, await traceDone);
  if (SAVE_TRACES) {
    mkdirSync(SAVE_TRACES, { recursive: true });
    await Bun.write(join(SAVE_TRACES, `${label}.json`), JSON.stringify({ traceEvents: events }));
  }

  const out: Metrics = { seconds };
  for (const k of ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"]) {
    out[`perf.${k}`] = ((after[k]! - before[k]!) * 1000) / seconds; // CDP reports seconds
  }
  return { ...out, ...traceStats(events, seconds) };
}

async function perfMetrics(cdp: CDPSession) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((m) => [m.name, m.value])) as Metrics;
}

async function readTrace(cdp: CDPSession, handle: string) {
  let text = "";
  for (;;) {
    const chunk = await cdp.send("IO.read", { handle, size: 1 << 20 });
    text += chunk.base64Encoded ? Buffer.from(chunk.data, "base64").toString() : chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send("IO.close", { handle });
  const parsed = JSON.parse(text);
  return (Array.isArray(parsed) ? parsed : parsed.traceEvents) as TraceEvent[];
}

interface TraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  tdur?: number;
  args?: { name?: string };
}

/**
 * Sum of complete events per thread, counting only the outermost ones: an event
 * that starts inside an already counted event on the same thread is nested.
 */
function topLevel(events: TraceEvent[]) {
  const byThread = new Map<string, TraceEvent[]>();
  for (const e of events) {
    const key = `${e.pid}:${e.tid}`;
    (byThread.get(key) ?? byThread.set(key, []).get(key)!).push(e);
  }
  const out: { e: TraceEvent; dur: number; cpu: number }[] = [];
  for (const list of byThread.values()) {
    list.sort((a, b) => a.ts - b.ts || b.dur! - a.dur!);
    let end = -Infinity;
    for (const e of list) {
      if (e.ts < end) continue;
      end = e.ts + e.dur!;
      out.push({ e, dur: e.dur! / 1000, cpu: (e.tdur ?? e.dur!) / 1000 });
    }
  }
  return out;
}

/** Outermost task wrappers: message-loop tasks, thread-pool tasks and raster worker tasks. */
const TASK_EVENTS = new Set([
  "RunTask",
  "ThreadControllerImpl::RunTask",
  "ThreadPool_RunTask",
  "TaskGraphRunner::RunTask",
]);

function traceStats(events: TraceEvent[], seconds: number): Metrics {
  const procName = new Map<number, string>();
  const threadName = new Map<string, string>();
  for (const e of events) {
    if (e.ph === "M" && e.name === "process_name")
      procName.set(e.pid, (e.args?.name ?? "").toLowerCase());
    if (e.ph === "M" && e.name === "thread_name")
      threadName.set(`${e.pid}:${e.tid}`, e.args?.name ?? "");
  }
  const kind = (pid: number) => {
    const n = procName.get(pid) ?? "";
    return n.includes("renderer")
      ? "renderer"
      : n.includes("gpu")
        ? "gpu"
        : n.includes("browser")
          ? "browser"
          : "other";
  };
  // The tracing service and the per-process Perfetto threads only exist because we trace.
  const isTracingOverhead = (e: TraceEvent) =>
    (procName.get(e.pid) ?? "").includes("tracing") ||
    threadName.get(`${e.pid}:${e.tid}`) === "PerfettoTrace";
  const complete = events.filter(
    (e) => e.ph === "X" && e.dur !== undefined && !isTracingOverhead(e),
  );
  const out: Metrics = {};
  // Several wrapper names can wrap the same task; merging them per thread avoids double counting.
  const tasks = topLevel(complete.filter((e) => TASK_EVENTS.has(e.name)));
  const groups: Record<string, (t: TraceEvent) => boolean> = {
    rendererMain: (t) => threadName.get(`${t.pid}:${t.tid}`) === "CrRendererMain",
    renderer: (t) => kind(t.pid) === "renderer",
    gpu: (t) => kind(t.pid) === "gpu",
    browser: (t) => kind(t.pid) === "browser",
    other: (t) => kind(t.pid) === "other", // network + audio services
    total: () => true,
  };
  for (const [k, match] of Object.entries(groups)) {
    const mine = tasks.filter((t) => match(t.e));
    out[`busy.${k}`] = mine.reduce((s, t) => s + t.dur, 0) / seconds;
    out[`cpu.${k}`] = mine.reduce((s, t) => s + t.cpu, 0) / seconds;
  }
  for (const name of PIPELINE_EVENTS) {
    const list = topLevel(complete.filter((e) => e.name === name));
    out[`${name}.perS`] = list.length / seconds;
    out[`${name}.msPerS`] = list.reduce((s, t) => s + t.dur, 0) / seconds;
  }
  // Instant markers: frames the compositor drew (0 when nothing animates) and
  // frames that needed the main thread (style/layout/paint).
  for (const name of ["DrawFrame", "BeginMainThreadFrame"]) {
    out[`${name}.perS`] = events.filter((e) => e.name === name && e.ph !== "X").length / seconds;
  }
  return out;
}

function frameStats(frames: number[], seconds: number): Metrics {
  const iv = frames
    .slice(1)
    .map((t, i) => t - frames[i]!)
    .sort((a, b) => a - b);
  const q = (p: number) => iv[Math.min(iv.length - 1, Math.floor(p * iv.length))] ?? 0;
  return {
    "frames.fps": frames.length / seconds,
    "frames.p50": q(0.5),
    "frames.p95": q(0.95),
    "frames.p99": q(0.99),
    "frames.max": iv.at(-1) ?? 0,
    "frames.over25": iv.filter((x) => x > 25).length,
    "frames.over50": iv.filter((x) => x > 50).length,
  };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

// ---------- Main ----------
const server = serveDist();
const browser = await chromium.launch({ headless: true });
try {
  const origin = `http://localhost:${server.port}`;
  if (SHOTS) {
    mkdirSync(dirname(resolve(SHOTS)), { recursive: true });
    for (const S of SIZES) await runOnce(browser, origin, S, "shots", 0, SHOTS);
    console.log(`screenshots written with prefix ${SHOTS}`);
  } else {
    const report: Record<string, unknown> = {
      dist: DIST,
      date: new Date().toISOString(),
      runs: RUNS,
      setup: "390x844 @3x mobile, CPU throttle 4x, headless Chromium",
      scenarios: {},
    };
    const rows: string[][] = [];
    for (const S of SIZES) {
      const perRun: Record<string, Metrics[]> = { moves: [], idle: [] };
      for (let r = 0; r < RUNS; r++) {
        const traced = await runOnce(browser, origin, S, "trace", r);
        const framed = await runOnce(browser, origin, S, "frames", r);
        for (const phase of ["moves", "idle"])
          perRun[phase]!.push({ ...traced[phase], ...framed[phase] });
        console.log(`S=${S} run ${r + 1}/${RUNS} done`);
      }
      const scenario: Record<string, unknown> = {};
      for (const [phase, runs] of Object.entries(perRun)) {
        const med = Object.fromEntries(
          Object.keys(runs[0]!).map((k) => [k, median(runs.map((m) => m[k]!))]),
        );
        scenario[phase] = { median: med, runs };
        rows.push([
          `S${S} ${phase}`,
          ...TABLE_KEYS.map((k) => med[k]!.toFixed(k.startsWith("frames.over") ? 0 : 1)),
        ]);
      }
      (report.scenarios as Record<string, unknown>)[`S${S}`] = scenario;
    }
    mkdirSync(dirname(resolve(OUT!)), { recursive: true });
    await Bun.write(OUT!, JSON.stringify(report, null, 2));
    printTable(rows);
    console.log(`\nwritten ${OUT}`);
  }
} finally {
  await browser.close();
  server.stop(true);
}

function printTable(rows: string[][]) {
  const header = ["scenario", ...TABLE_KEYS];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (r: string[]) => r.map((c, i) => c.padStart(widths[i]!)).join(" | ");
  console.log("\nmedians (ms per second of phase unless named otherwise)");
  console.log(line(header));
  for (const r of rows) console.log(line(r));
}
