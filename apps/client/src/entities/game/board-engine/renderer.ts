/**
 * The board renderer: one visible canvas, no Vue. It owns the art bitmap (the
 * static art, drawn once and rebuilt only when its inputs change), the sprite
 * cache, the motion timeline and the frame loop.
 *
 * The loop runs only while something moves (or waits to move). When idle, a
 * scene, theme or size change schedules exactly one draw. A frame that only
 * advances motion repaints just the rectangle around the moving tokens; so
 * does a new scene that only moves tokens (the last hop of a move sends one),
 * as the motion timeline carries them. Frames are timed by the frame's own
 * timestamp, so a glide advances in even steps. While
 * the legal tokens flash and nothing moves, one timeout per step wakes the
 * renderer, which repaints just the legal tokens' rectangle; no timeout is set
 * once the flash is over. A browser without a 2D context (jsdom) makes every
 * call a no-op.
 */
import { createFlash } from "./flash";
import { createMotion } from "./motion";
import { paintArt } from "./paint-art";
import { paintPieces } from "./paint-pieces";
import type { Point, Scene } from "./scene";
import { createSpriteCache } from "./sprites";
import type { MakeCanvas } from "./sprites";
import type { BoardTheme } from "./theme";

export interface BoardRenderer {
  setScene(scene: Scene): void;
  setTheme(theme: BoardTheme): void;
  /** `cssSize` is the board's side in CSS px. */
  resize(cssSize: number, dpr: number): void;
  destroy(): void;
}

/** More device pixels than this buys no visible sharpness, only fill cost. */
const MAX_DPR = 3;

const defaultMakeCanvas: MakeCanvas = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/**
 * Everything a scene draws except where its tokens rest: the motion timeline
 * moves tokens, and the dirty rectangle repaints them. Two scenes with the
 * same key differ only in token positions.
 */
function paintKey(s: Scene): string {
  return JSON.stringify([
    s.geometry.boardSize,
    s.geometry.rotation,
    s.seatColors,
    s.tokens.map((t) => [t.id, t.color, t.edge, t.legal]),
    s.ghosts,
    s.walls,
    s.badges,
  ]);
}

export function createBoardRenderer(
  canvas: HTMLCanvasElement,
  makeCanvas: MakeCanvas = defaultMakeCanvas,
): BoardRenderer {
  const ctx = canvas.getContext("2d");
  const motion = createMotion();
  const flash = createFlash();
  const sprites = createSpriteCache(makeCanvas);

  let scene: Scene | null = null;
  let theme: BoardTheme | null = null;
  let backing = 0;
  let frameId: number | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  /** Set by anything but motion; the next frame then redraws the whole canvas. */
  let fullRedraw = true;
  /** Where each token was drawn in the last frame. */
  let drawn = new Map<string, Point>();
  /** The flash step the last frame drew. */
  let drawnFlashOn = false;
  /** `paintKey` of the current scene. */
  let sceneKey = "";

  let art: {
    image: HTMLCanvasElement | OffscreenCanvas;
    key: string;
    theme: BoardTheme;
  } | null = null;

  /** The art bitmap, redrawn only when board size, rotation, seats, canvas size or theme change. */
  function artBitmap(s: Scene, t: BoardTheme) {
    const key = `${backing}|${s.geometry.boardSize}|${s.geometry.rotation}|${s.seatColors
      .map((c) => c.base + c.edge)
      .join()}`;
    if (art && art.key === key && art.theme === t) return art.image;
    const image = art?.image.width === backing ? art.image : makeCanvas(backing, backing);
    const artCtx = image.getContext("2d") as CanvasRenderingContext2D | null;
    if (artCtx) {
      artCtx.setTransform(1, 0, 0, 1, 0, 0);
      artCtx.clearRect(0, 0, backing, backing);
      const k = backing / (2 * s.half);
      artCtx.setTransform(k, 0, 0, k, 0, 0);
      paintArt(artCtx, s.geometry, s.seatColors, t);
    }
    art = { image, key, theme: t };
    return image;
  }

  /**
   * The device-pixel rectangle that covers every token that moved since the
   * last frame, at its old and new spot, and (on a flash step) every legal
   * token (sprite bounds plus a 1 px margin). Null when nothing changed.
   */
  function dirtyRect(s: Scene, positions: Map<string, Point>, k: number, flashChanged: boolean) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const token of s.tokens) {
      const next = positions.get(token.id) ?? token;
      const prev = drawn.get(token.id) ?? next;
      if (next.cx === prev.cx && next.cy === prev.cy && !(flashChanged && token.legal)) continue;
      const half = sprites.get(token.color, token.edge, token.legal).size / 2;
      for (const at of [prev, next]) {
        x0 = Math.min(x0, (at.cx - half) * k);
        y0 = Math.min(y0, (at.cy - half) * k);
        x1 = Math.max(x1, (at.cx + half) * k);
        y1 = Math.max(y1, (at.cy + half) * k);
      }
    }
    if (x0 === Infinity) return null;
    const x = Math.max(0, Math.floor(x0) - 1);
    const y = Math.max(0, Math.floor(y0) - 1);
    return {
      x,
      y,
      w: Math.min(backing, Math.ceil(x1) + 1) - x,
      h: Math.min(backing, Math.ceil(y1) + 1) - y,
    };
  }

  /**
   * A frame that only advances motion redraws just the rectangle around the
   * tokens that moved; a scene that changes what is drawn, a theme or a size
   * redraws everything.
   */
  function draw(now: number) {
    if (!ctx || !scene || !theme || backing === 0) return;
    const k = backing / (2 * scene.half);
    sprites.configure(k, theme.tokenShadow);
    const positions = motion.positions(now);
    const flashOn = flash.isOn(now);
    const rect = fullRedraw
      ? { x: 0, y: 0, w: backing, h: backing }
      : dirtyRect(scene, positions, k, flashOn !== drawnFlashOn);
    fullRedraw = false;
    drawn = positions;
    drawnFlashOn = flashOn;
    if (!rect || rect.w <= 0 || rect.h <= 0) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.clearRect(rect.x, rect.y, rect.w, rect.h);
    ctx.drawImage(
      artBitmap(scene, theme),
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
    );
    ctx.setTransform(k, 0, 0, k, 0, 0);
    paintPieces(ctx, scene, positions, sprites, theme, flashOn);
    ctx.restore();
  }

  function frame(now: number) {
    frameId = null;
    draw(now);
    if (motion.isActive(now)) {
      // The loop already draws every frame, so no timeout is needed.
      clearFlashTimer();
      schedule();
    } else {
      scheduleFlashStep(now);
    }
  }

  function clearFlashTimer() {
    if (flashTimer !== null) clearTimeout(flashTimer);
    flashTimer = null;
  }

  /** One timeout to the next flash step; it wakes a single frame, no loop. */
  function scheduleFlashStep(now: number) {
    clearFlashTimer();
    if (destroyed) return;
    const at = flash.nextStepAt(now);
    if (at === null) return;
    flashTimer = setTimeout(
      () => {
        flashTimer = null;
        schedule();
      },
      Math.max(0, at - now),
    );
  }

  function schedule() {
    if (!ctx || destroyed || frameId !== null) return;
    frameId = requestAnimationFrame(frame);
  }

  return {
    setScene(next) {
      if (!ctx || destroyed) return;
      scene = next;
      const key = paintKey(next);
      if (key !== sceneKey) fullRedraw = true;
      sceneKey = key;
      const now = performance.now();
      motion.update(next, now);
      flash.update(
        next.tokens.filter((token) => token.legal).map((token) => token.id),
        next.reducedMotion,
        now,
      );
      schedule();
    },

    setTheme(next) {
      theme = next;
      fullRedraw = true;
      schedule();
    },

    resize(cssSize, dpr) {
      const next = Math.round(cssSize * Math.min(dpr, MAX_DPR));
      if (next === backing) return;
      backing = next;
      canvas.width = canvas.height = next;
      fullRedraw = true;
      schedule();
    },

    destroy() {
      destroyed = true;
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      clearFlashTimer();
      sprites.clear();
      art = null;
    },
  };
}
