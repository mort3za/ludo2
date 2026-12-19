/**
 * The static board art, drawn like the old SVG: porcelain panel, path ribbon,
 * cells, home columns, yard nests and the center rosette. Pure drawing onto a
 * given context; it expects board units with the origin at the board's top-left
 * corner. The caller caches the result (see renderer.ts).
 */
import { CELLS_PER_ARM } from "@ludo/shared";
import type { BoardGeometry, SeatColor } from "./scene";
import type { BoardTheme } from "./theme";

/** 5-point star, outer radius 10, centered on the origin. */
const STAR_PATH =
  "M0,-10 L2.351,-3.236 L9.511,-3.09 L3.804,1.236 L5.878,8.09 L0,4 L-5.878,8.09 L-3.804,1.236 L-9.511,-3.09 L-2.351,-3.236 Z";
const CHEVRON_PATH = "M-0.1,-0.17 L0.08,0 L-0.1,0.17";
const CELL = 0.86;
const CELL_RADIUS = 0.26;
const HOME_OPACITY = [0.3, 0.46, 0.64, 0.84];
const FALLBACK_SEAT: SeatColor = { base: "#8a9180", edge: "#5d6457" };
const rad = (deg: number) => (deg * Math.PI) / 180;

function roundedSquare(ctx: CanvasRenderingContext2D, side: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(-side / 2, -side / 2, side, side, radius);
}

/** Fill, then stroke, each with its own opacity (like SVG fill-opacity and stroke-opacity). */
function paintShape(
  ctx: CanvasRenderingContext2D,
  fill: string | null,
  fillAlpha: number,
  stroke: string,
  strokeAlpha: number,
  lineWidth: number,
) {
  if (fill) {
    ctx.globalAlpha = fillAlpha;
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.globalAlpha = strokeAlpha;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintPanel(ctx: CanvasRenderingContext2D, geometry: BoardGeometry, theme: BoardTheme) {
  const { half, panel } = geometry.frame;
  ctx.fillStyle = theme.panel;
  ctx.strokeStyle = theme.rim;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  if (panel === "square") {
    ctx.roundRect(-half, -half, half * 2, half * 2, 1.5);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-half + 0.06, -half + 0.06, half * 2 - 0.12, half * 2 - 0.12, 1.44);
  } else {
    ctx.arc(0, 0, half, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, half - 0.06, 0, Math.PI * 2);
  }
  ctx.stroke();
}

export function paintArt(
  ctx: CanvasRenderingContext2D,
  geometry: BoardGeometry,
  seatColors: SeatColor[],
  theme: BoardTheme,
): void {
  const { boardSize, rotation, layout, frame } = geometry;
  const seat = (n: number) => seatColors[n - 1] ?? FALLBACK_SEAT;
  const star = new Path2D(STAR_PATH);
  const chevron = new Path2D(CHEVRON_PATH);

  const len = boardSize * CELLS_PER_ARM;
  const startSeatByIndex = new Map<number, number>();
  const entrySeatByIndex = new Map<number, number>();
  for (let s = 1; s <= boardSize; s++) {
    startSeatByIndex.set((s - 1) * CELLS_PER_ARM, s);
    entrySeatByIndex.set(((s - 1) * CELLS_PER_ARM + len - 1) % len, s);
  }

  ctx.save();
  ctx.translate(frame.half, frame.half);
  paintPanel(ctx, geometry, theme);

  // Everything else turns with the board; the panel does not.
  ctx.rotate(rad(rotation));

  // Path ribbon behind the track and into each home column.
  ctx.strokeStyle = theme.ribbon;
  ctx.lineWidth = 1.1;
  ctx.lineJoin = "round";
  ctx.beginPath();
  layout.track.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.stroke();
  ctx.lineCap = "round";
  layout.homes.forEach((home, i) => {
    const entryIndex = (i * CELLS_PER_ARM + len - 1) % len;
    const entry = layout.track[entryIndex]!;
    const inner = home[home.length - 1]!;
    ctx.beginPath();
    ctx.moveTo(entry.x, entry.y);
    ctx.lineTo(inner.x, inner.y);
    ctx.stroke();
  });
  ctx.lineCap = "butt";

  // Yard nests with their sockets.
  frame.nests.forEach((nest, i) => {
    const { base } = seat(i + 1);
    ctx.save();
    ctx.translate(nest.cx, nest.cy);
    ctx.rotate(rad(nest.angle));
    roundedSquare(ctx, nest.side, nest.side * 0.3);
    paintShape(ctx, base, theme.nestOpacity, base, 0.28, 0.04);
    ctx.restore();
    for (const slot of layout.yards[i]!) {
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, frame.socketRadius, 0, Math.PI * 2);
      paintShape(ctx, theme.socket, 1, base, 0.35, 0.035);
    }
  });

  // Center rosette: one leaf per seat, pointing to its home column.
  ctx.beginPath();
  ctx.arc(0, 0, frame.centerRadius, 0, Math.PI * 2);
  ctx.fillStyle = theme.center;
  ctx.fill();
  frame.leaves.forEach((leaf, i) => {
    ctx.save();
    ctx.rotate(rad(leaf.angle));
    const { width: w, length: l } = leaf;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = seat(i + 1).base;
    ctx.fill(new Path2D(`M0,-0.18 Q${w},${-l * 0.5} 0,${-l} Q${-w},${-l * 0.5} 0,-0.18 Z`));
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 0.04;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -l * 0.25);
    ctx.lineTo(0, -l * 0.8);
    ctx.stroke();
    ctx.restore();
  });
  ctx.beginPath();
  ctx.arc(0, 0, 0.3, 0, Math.PI * 2);
  paintShape(ctx, theme.cell, 1, theme.cellEdge, 1, 0.03);

  // Track cells, start squares (star) and entry chevrons.
  layout.track.forEach((cell, i) => {
    const startSeat = startSeatByIndex.get(i);
    const entrySeat = entrySeatByIndex.get(i);
    ctx.save();
    ctx.translate(cell.x, cell.y);
    ctx.save();
    ctx.rotate(rad(frame.trackAngles[i]!));
    roundedSquare(ctx, CELL, CELL_RADIUS);
    if (startSeat) paintShape(ctx, seat(startSeat).base, 1, seat(startSeat).edge, 0.35, 0.03);
    else paintShape(ctx, theme.cell, 1, theme.cellEdge, 1, 0.03);
    ctx.restore();
    if (startSeat) {
      // The star stays upright on screen.
      ctx.save();
      ctx.rotate(rad(-rotation));
      ctx.scale(0.026, 0.026);
      ctx.fillStyle = "#fff";
      ctx.fill(star);
      ctx.restore();
    }
    if (entrySeat) {
      ctx.rotate(rad(frame.entryAngles[entrySeat - 1]!));
      ctx.strokeStyle = seat(entrySeat).base;
      ctx.lineWidth = 0.07;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke(chevron);
    }
    ctx.restore();
  });

  // Home columns, stronger toward the center.
  layout.homes.forEach((home, i) => {
    const { base } = seat(i + 1);
    home.forEach((cell, j) => {
      ctx.save();
      ctx.translate(cell.x, cell.y);
      ctx.rotate(rad(frame.homeAngles[i]!));
      roundedSquare(ctx, CELL, CELL_RADIUS);
      paintShape(ctx, base, HOME_OPACITY[j] ?? 1, base, 0.5, 0.03);
      ctx.restore();
    });
  });

  ctx.restore();
}
