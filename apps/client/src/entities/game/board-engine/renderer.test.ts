import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIMINGS } from "@ludo/shared";
import { createBoardRenderer } from "./renderer";
import { computeBoardScene } from "./scene";
import type { Scene } from "./scene";
import type { BoardTheme } from "./theme";

const theme: BoardTheme = {
  panel: "#fff",
  panelSolid: "#fff",
  rim: "#fff",
  ribbon: "#eee",
  cell: "#fff",
  cellEdge: "#ddd",
  socket: "#fff",
  center: "#eee",
  nestOpacity: 0.1,
  badge: "#111",
  badgeInk: "#fff",
  tokenShadow: "rgba(0, 0, 0, 0.2)",
  ink: "#111",
  fontFamily: "sans-serif",
};

interface Call {
  name: string;
  args: unknown[];
}

/** A 2D context that accepts every call and records it. */
function fakeContext() {
  const calls: Call[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (_, name: string) => {
      if (name === "createRadialGradient") return () => ({ addColorStop() {} });
      return (...args: unknown[]) => {
        calls.push({ name, args });
        return args;
      };
    },
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function fakeCanvas() {
  const { ctx, calls } = fakeContext();
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  return { canvas, calls };
}

const makeCanvas = () => fakeCanvas().canvas;

const sceneOf = (
  cell: string,
  movingPath?: Parameters<typeof computeBoardScene>[0]["movingPath"],
) =>
  computeBoardScene({
    boardSize: 4,
    tokens: [{ id: "a", color: "blue", cell }],
    animatingTokenId: movingPath ? "a" : undefined,
    movingPath,
    reducedMotion: false,
  });

const legalSceneOf = (ids: string[], reducedMotion = false) =>
  computeBoardScene({
    boardSize: 4,
    tokens: [
      { id: "a", color: "blue", cell: "T/8" },
      { id: "b", color: "blue", cell: "T/20" },
      { id: "c", color: "red", cell: "T/30" },
    ],
    legalTokenIds: ids,
    reducedMotion,
  });

/** Move the clock and fire the timeouts due by then, as the browser would. */
function advanceTo(time: number) {
  vi.advanceTimersByTime(time - clock);
  clock = time;
}

let queue: Array<(time: number) => void>;
let clock: number;

const drawsOf = (calls: Call[]) => calls.filter((c) => c.name === "drawImage").length;

/** Area (device px) of each clearRect on the visible canvas. */
const clearedAreas = (calls: Call[]) =>
  calls
    .filter((c) => c.name === "clearRect")
    .map((c) => (c.args[2] as number) * (c.args[3] as number));

function runFrame() {
  const run = queue.shift()!;
  run(clock);
}

beforeEach(() => {
  queue = [];
  clock = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: (time: number) => void) => queue.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => queue.pop());
  vi.stubGlobal("Path2D", class {});
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createBoardRenderer", () => {
  it("draws once for a change while idle, and then stops asking for frames", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setTheme(theme);
    renderer.resize(400, 2);
    renderer.setScene(sceneOf("T/8"));
    renderer.setScene(sceneOf("T/8"));

    expect(canvas.width).toBe(800);
    expect(queue).toHaveLength(1);
    runFrame();

    expect(queue).toHaveLength(0);
    // The art bitmap plus one token sprite.
    expect(drawsOf(calls)).toBe(2);
  });

  it("keeps drawing every frame while a glide runs, and stops when it ends", () => {
    const { canvas } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(
      sceneOf("T/8", {
        tokenId: "a",
        from: "T/8",
        path: ["T/9", "T/10"],
        startAt: 0,
        nonce: 1,
      }),
    );

    runFrame();
    expect(queue).toHaveLength(1);
    clock = TIMINGS.tokenStep;
    runFrame();
    expect(queue).toHaveLength(1);
    clock = 2 * TIMINGS.tokenStep;
    runFrame();
    expect(queue).toHaveLength(0);
  });

  it("repaints only a small rectangle for a frame that advances a glide", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    const glide = sceneOf("T/8", {
      tokenId: "a",
      from: "T/8",
      path: ["T/9", "T/10"],
      startAt: 0,
      nonce: 1,
    });
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(glide);
    runFrame();
    clock = TIMINGS.tokenStep / 2;
    runFrame();
    clock = TIMINGS.tokenStep;
    runFrame();

    const [first, ...rest] = clearedAreas(calls);
    expect(first).toBe(400 * 400);
    expect(rest).toHaveLength(2);
    for (const area of rest) expect(area).toBeLessThan(first! / 10);
  });

  it("redraws everything again after a scene that changes what is drawn", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(legalSceneOf([], true));
    runFrame();
    renderer.setScene(legalSceneOf(["a"], true));
    runFrame();

    expect(clearedAreas(calls)).toEqual([400 * 400, 400 * 400]);
  });

  it("skips a frame where nothing moved after a scene that only starts a glide", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(sceneOf("T/8"));
    runFrame();
    renderer.setScene(
      sceneOf("T/8", {
        tokenId: "a",
        from: "T/8",
        path: ["T/9"],
        startAt: 50,
        nonce: 1,
      }),
    );
    runFrame();
    // Before the glide starts: the token has not moved.
    clock = 20;
    runFrame();

    expect(clearedAreas(calls)).toEqual([400 * 400]);
  });

  it("keeps repainting only a small rectangle when each hop of a glide sends a new scene", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    const move = { tokenId: "a", from: "T/8", path: ["T/9", "T/10", "T/11"], startAt: 0, nonce: 1 };
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(sceneOf("T/8", move));
    runFrame();
    // Each hop moves the token's cell in the game state; the glide carries on.
    for (const [hop, cell] of move.path.entries()) {
      clock = (hop + 0.5) * TIMINGS.tokenStep;
      renderer.setScene(sceneOf(cell, move));
      runFrame();
    }

    const [first, ...rest] = clearedAreas(calls);
    expect(first).toBe(400 * 400);
    expect(rest).toHaveLength(3);
    for (const area of rest) expect(area).toBeLessThan(first! / 10);
  });

  it("moves a glide by the frame's timestamp, not the time the frame code runs", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setTheme(theme);
    renderer.resize(400, 1);
    renderer.setScene(
      sceneOf("T/8", { tokenId: "a", from: "T/8", path: ["T/9"], startAt: 0, nonce: 1 }),
    );
    runFrame();
    // The frame is stamped at the glide's start; its code runs later.
    const run = queue.shift()!;
    clock = TIMINGS.tokenStep / 2;
    run(0);

    expect(clearedAreas(calls)).toEqual([400 * 400]);
  });

  it("draws nothing without a theme or a size, and nothing after destroy", () => {
    const { canvas, calls } = fakeCanvas();
    const renderer = createBoardRenderer(canvas, makeCanvas);
    renderer.setScene(sceneOf("T/8"));
    runFrame();
    expect(drawsOf(calls)).toBe(0);

    renderer.destroy();
    renderer.setScene(sceneOf("T/9"));
    expect(queue).toHaveLength(0);
  });

  it("does nothing when the canvas has no 2D context", () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    const renderer = createBoardRenderer(canvas, makeCanvas);

    renderer.setTheme(theme);
    renderer.resize(400, 2);
    renderer.setScene({} as Scene);

    expect(queue).toHaveLength(0);
  });

  describe("legal token flash", () => {
    const STEP = TIMINGS.legalFlashStep;
    const DURATION = TIMINGS.legalFlashDuration;

    function startFlash() {
      const { canvas, calls } = fakeCanvas();
      const renderer = createBoardRenderer(canvas, makeCanvas);
      renderer.setTheme(theme);
      renderer.resize(400, 1);
      renderer.setScene(legalSceneOf(["a", "b"]));
      runFrame();
      return { renderer, calls };
    }

    it("steps with one timeout each, repainting only a small rectangle", () => {
      const { calls } = startFlash();
      expect(vi.getTimerCount()).toBe(1);
      expect(queue).toHaveLength(0);

      for (let step = 1; step <= 3; step++) {
        advanceTo(step * STEP);
        expect(queue).toHaveLength(1);
        runFrame();
      }

      const [first, ...rest] = clearedAreas(calls);
      expect(first).toBe(400 * 400);
      expect(rest).toHaveLength(3);
      for (const area of rest) expect(area).toBeLessThan(first! / 4);
      // Never a frame loop: nothing queued between steps.
      expect(queue).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(1);
    });

    it("schedules nothing after the flash duration", () => {
      startFlash();
      for (let at = STEP; at <= DURATION; at += STEP) {
        advanceTo(at);
        if (queue.length > 0) runFrame();
      }

      expect(vi.getTimerCount()).toBe(0);
      expect(queue).toHaveLength(0);
      advanceTo(DURATION + 10 * STEP);
      expect(queue).toHaveLength(0);
    });

    it("does not flash under reduced motion", () => {
      const { canvas } = fakeCanvas();
      const renderer = createBoardRenderer(canvas, makeCanvas);
      renderer.setTheme(theme);
      renderer.resize(400, 1);
      renderer.setScene(legalSceneOf(["a"], true));
      runFrame();

      expect(vi.getTimerCount()).toBe(0);
    });

    it("stops the timeout when the legal tokens go away or the renderer is destroyed", () => {
      const { renderer } = startFlash();
      renderer.setScene(legalSceneOf([]));
      runFrame();
      expect(vi.getTimerCount()).toBe(0);

      renderer.setScene(legalSceneOf(["c"]));
      runFrame();
      expect(vi.getTimerCount()).toBe(1);
      renderer.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
