import { CELLS_PER_ARM, HOME_COLUMN_LENGTH, TOKENS_PER_PLAYER } from "@ludo/shared";

export interface CellPos {
  x: number;
  y: number;
  id: string;
  seatIndex?: number;
}

export interface BoardLayout {
  track: CellPos[];
  homes: CellPos[][];
  yards: CellPos[][];
  center: { x: number; y: number };
  viewBox: string;
  cellSize: number;
}

function computeClassicFourSeatLayout(): BoardLayout {
  const ARM_ROWS = Math.floor(CELLS_PER_ARM / 2);
  // Arms sit at axial distances [armBase, armBase + ARM_ROWS] from the center.
  // armBase = 2 (not 1) leaves the inner ring at distance 1 empty for both track and
  // home cells. That keeps the 44 logical track cells geometrically distinct — with
  // armBase = 1 the (perp ±1, distance 1) inner-corner positions are claimed by both
  // an arm's right column and the next arm's left column, causing two consecutive
  // track cells to render at the same coordinates and tokens to appear to skip a
  // step when crossing an arm boundary.
  const armBase = 2;
  // Home column reaches outward to be adjacent to the tip and stops one cell short
  // of the center, mirroring the arm spacing.
  const homeBase = 2;
  // T/1 is the "start square" where tokens emerge from the yard: the outermost cell
  // of the arm's right (inward-returning) column, sitting on the board edge next to
  // the yard. With ARM_ROWS=5 the arm laid out as [left×5, tip, right×5] puts that
  // cell at flatTrack[ARM_ROWS+1]. This also places each seat's entry square (the
  // cell before the home column) on the arm tip, adjacent to H/x/1.
  const startOffset = ARM_ROWS + 1;
  const yardCenter = 4.3;
  const yardSpacing = 1.6;
  const snap = (value: number) => {
    const rounded = Math.round(value * 1_000_000) / 1_000_000;
    return Object.is(rounded, -0) ? 0 : rounded;
  };

  const track: CellPos[] = [];
  const homes: CellPos[][] = [];
  const yards: CellPos[][] = [];
  const flatTrack: Array<Pick<CellPos, "x" | "y">> = [];

  for (let a = 0; a < 4; a++) {
    const seat = a + 1;
    const θ = -Math.PI / 2 + (a * Math.PI) / 2;
    const dx = Math.cos(θ);
    const dy = Math.sin(θ);
    const px = -Math.sin(θ);
    const py = Math.cos(θ);

    const armTrack: Array<Pick<CellPos, "x" | "y">> = [];

    // Left column outward: 5 cells at distances armBase..armBase+4, perp -1.
    for (let row = 0; row < ARM_ROWS; row++) {
      armTrack.push({
        x: snap((armBase + row) * dx - px),
        y: snap((armBase + row) * dy - py),
      });
    }

    // Tip: 1 cell at distance armBase+ARM_ROWS-1, perp 0.
    armTrack.push({
      x: snap((armBase + ARM_ROWS - 1) * dx),
      y: snap((armBase + ARM_ROWS - 1) * dy),
    });

    // Right column inward: 5 cells at distances armBase+4..armBase, perp +1.
    for (let row = ARM_ROWS - 1; row >= 0; row--) {
      armTrack.push({
        x: snap((armBase + row) * dx + px),
        y: snap((armBase + row) * dy + py),
      });
    }

    flatTrack.push(...armTrack);

    const homeCol: CellPos[] = [];
    for (let i = 0; i < HOME_COLUMN_LENGTH; i++) {
      homeCol.push({
        x: snap((homeBase + HOME_COLUMN_LENGTH - 1 - i) * dx),
        y: snap((homeBase + HOME_COLUMN_LENGTH - 1 - i) * dy),
        id: `H/${seat}/${i + 1}`,
        seatIndex: seat,
      });
    }
    homes.push(homeCol);

    const qx = Math.sign(dx + px) || 1;
    const qy = Math.sign(dy + py) || -1;
    const yardCells: CellPos[] = [];
    for (let j = 0; j < TOKENS_PER_PLAYER; j++) {
      const col = j % 2;
      const row = Math.floor(j / 2);
      yardCells.push({
        x: snap(qx * yardCenter + (col - 0.5) * yardSpacing),
        y: snap(qy * yardCenter + (row - 0.5) * yardSpacing),
        id: `Y/${seat}/${j + 1}`,
        seatIndex: seat,
      });
    }
    yards.push(yardCells);
  }

  const trackLen = 4 * CELLS_PER_ARM;
  for (let i = 0; i < trackLen; i++) {
    const pos = flatTrack[(i + startOffset) % trackLen]!;
    track.push({
      x: pos.x,
      y: pos.y,
      id: `T/${i + 1}`,
    });
  }

  const all = [...track, ...homes.flat(), ...yards.flat()];
  const margin = 2;
  const minX = Math.min(...all.map((c) => c.x)) - margin;
  const minY = Math.min(...all.map((c) => c.y)) - margin;
  const maxX = Math.max(...all.map((c) => c.x)) + margin;
  const maxY = Math.max(...all.map((c) => c.y)) + margin;

  return {
    track,
    homes,
    yards,
    center: { x: 0, y: 0 },
    viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`,
    cellSize: 0.4,
  };
}

/**
 * Compute (x, y) positions for every cell on a parametric S-seat Ludo board.
 *
 * Arms are evenly spaced clockwise. Seat 1 arm points up (north).
 * For S=4 the layout forms a cross; for S≥5 a star.
 */
export function computeBoardLayout(S: number): BoardLayout {
  if (S === 4) {
    return computeClassicFourSeatLayout();
  }

  // Inner radius: circumradius of a regular S-gon with side 3
  const R = 1.5 / Math.sin(Math.PI / S);
  const ARM_ROWS = Math.floor(CELLS_PER_ARM / 2);
  // Rotate logical track IDs so T/1 (each seat's start/safe square) lands on the
  // outer cell of the arm's right/inward-returning column next to the yard — a full
  // lap before its entry square at the arm tip — matching the 4-seat cross layout.
  // Without this, T/1 sat on the innermost left-column cell beside the center.
  const startOffset = ARM_ROWS + 1;

  const track: CellPos[] = [];
  const homes: CellPos[][] = [];
  const yards: CellPos[][] = [];
  const flatTrack: Array<Pick<CellPos, "x" | "y">> = [];

  for (let a = 0; a < S; a++) {
    const seat = a + 1;
    // Arm angle: seat 1 points up (-π/2), clockwise
    const θ = -Math.PI / 2 + (a * (2 * Math.PI)) / S;
    const dx = Math.cos(θ);
    const dy = Math.sin(θ);
    // Perpendicular: visual-right when facing outward (in SVG y-down)
    const px = -Math.sin(θ);
    const py = Math.cos(θ);

    const armTrack: Array<Pick<CellPos, "x" | "y">> = [];

    // Track cells per arm: left column outward → tip → right column inward.
    // This ordering makes the last cell of each arm geometrically adjacent to
    // the first cell of the next arm, and produces a clockwise overall circuit.

    // Left column going outward (-px side)
    for (let row = 0; row < ARM_ROWS; row++) {
      armTrack.push({
        x: (R + row) * dx - px,
        y: (R + row) * dy - py,
      });
    }

    // Tip cell: center column, outermost row
    armTrack.push({
      x: (R + ARM_ROWS - 1) * dx,
      y: (R + ARM_ROWS - 1) * dy,
    });

    // Right column going inward (+px side)
    for (let row = ARM_ROWS - 1; row >= 0; row--) {
      armTrack.push({
        x: (R + row) * dx + px,
        y: (R + row) * dy + py,
      });
    }

    flatTrack.push(...armTrack);

    // Home column: outer cell (adjacent to the arm tip / entry square) inward to
    // the center, so the final home cell H/x/4 sits next to the central goal —
    // matching the 4-seat cross layout.
    const homeCol: CellPos[] = [];
    for (let i = 0; i < HOME_COLUMN_LENGTH; i++) {
      homeCol.push({
        x: (R + HOME_COLUMN_LENGTH - 1 - i) * dx,
        y: (R + HOME_COLUMN_LENGTH - 1 - i) * dy,
        id: `H/${seat}/${i + 1}`,
        seatIndex: seat,
      });
    }
    homes.push(homeCol);

    // Yard (4 token spots in a 2×2 grid between arms)
    const yardAngle = θ + Math.PI / S;
    const ydx = Math.cos(yardAngle);
    const ydy = Math.sin(yardAngle);
    const ypx = -Math.sin(yardAngle);
    const ypy = Math.cos(yardAngle);
    // Far enough out along the bisector that the 2x2 yard clears both
    // neighbouring arms. With many seats the arms are close together near the
    // center, so the yard moves outward (S = 7, 8); for S <= 6 this is R + 2.5.
    const yardR = Math.max(R + 2.5, 2.75 / Math.sin(Math.PI / S));
    const yardCells: CellPos[] = [];
    for (let j = 0; j < TOKENS_PER_PLAYER; j++) {
      const col = ((j % 2) - 0.5) * 1.2;
      const row = (Math.floor(j / 2) - 0.5) * 1.2;
      yardCells.push({
        x: yardR * ydx + col * ypx + row * ydx,
        y: yardR * ydy + col * ypy + row * ydy,
        id: `Y/${seat}/${j + 1}`,
        seatIndex: seat,
      });
    }
    yards.push(yardCells);
  }

  // Assign logical track IDs to the flat clockwise circuit, rotated by startOffset
  // so each seat's start square sits next to its yard rather than the center.
  const trackLen = S * CELLS_PER_ARM;
  for (let i = 0; i < trackLen; i++) {
    const pos = flatTrack[(i + startOffset) % trackLen]!;
    track.push({
      x: pos.x,
      y: pos.y,
      id: `T/${i + 1}`,
    });
  }

  // Compute viewBox from extents
  const all = [...track, ...homes.flat(), ...yards.flat()];
  const margin = 2;
  const minX = Math.min(...all.map((c) => c.x)) - margin;
  const minY = Math.min(...all.map((c) => c.y)) - margin;
  const maxX = Math.max(...all.map((c) => c.x)) + margin;
  const maxY = Math.max(...all.map((c) => c.y)) + margin;

  // Cell size scales inversely with S for readability
  const cellSize = S <= 5 ? 0.4 : 0.35;

  return {
    track,
    homes,
    yards,
    center: { x: 0, y: 0 },
    viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`,
    cellSize,
  };
}

/**
 * Player colors: `base` fills tokens, start squares and home columns; `edge` is
 * the darker rim. Fixed across themes (players must look the same to everyone).
 */
const PLAYER_COLORS: Record<string, { base: string; edge: string }> = {
  red: { base: "#e5484d", edge: "#a8262b" },
  blue: { base: "#3b78f2", edge: "#1e4fb3" },
  green: { base: "#2e9f5b", edge: "#18703a" },
  yellow: { base: "#f2b200", edge: "#a87700" },
  purple: { base: "#8e4ec6", edge: "#5e2c8e" },
  orange: { base: "#f46a1f", edge: "#b0430a" },
  cyan: { base: "#0aa2bd", edge: "#056f82" },
  pink: { base: "#e13d84", edge: "#a21e59" },
};

const FALLBACK_COLOR = { base: "#8a9180", edge: "#5d6457" };

/** Map a PlayerColor name to its base hex color. */
export function playerColorHex(color: string): string {
  return (PLAYER_COLORS[color] ?? FALLBACK_COLOR).base;
}

/** Map a PlayerColor name to its darker rim hex color. */
export function playerColorEdge(color: string): string {
  return (PLAYER_COLORS[color] ?? FALLBACK_COLOR).edge;
}

/** Rotate a point around the board center (0, 0) by `deg` degrees (SVG, y down). */
export function rotatePoint(x: number, y: number, deg: number): { x: number; y: number } {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return { x: x * c - y * s, y: x * s + y * c };
}

/** Rotation (degrees) that turns the viewer's own arm to the bottom of the screen. */
export function boardRotation(boardSize: number, localSeat?: number): number {
  if (!localSeat) return 0;
  return 180 - (localSeat - 1) * (360 / boardSize);
}

/** Drawing-only data for the board art. Cell centers still come from `BoardLayout`. */
export interface BoardFrame {
  /** Half the side of the square viewBox, centered on (0, 0). */
  half: number;
  viewBox: string;
  /** Rounded square for the 4-seat cross, circle for the star boards. */
  panel: "square" | "circle";
  /** Rotation (deg) of each track cell's rounded square, by track index. */
  trackAngles: number[];
  /** Rotation (deg) of each seat's home-column squares, by seat - 1. */
  homeAngles: number[];
  /** Direction (deg) from each seat's entry square into its home column. */
  entryAngles: number[];
  /** Rounded "nest" behind each yard, by seat - 1. */
  nests: { cx: number; cy: number; side: number; angle: number }[];
  /** Radius of a yard socket. */
  socketRadius: number;
  /** One rosette leaf per seat, pointing to that seat's home column. */
  leaves: { angle: number; length: number; width: number }[];
  /** Radius of the plain disc behind the rosette. */
  centerRadius: number;
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Drawing data for the Grove board: cell orientation per arm, yard nests and
 * the center rosette. Pure and cheap; computed once per board size.
 */
export function computeBoardFrame(
  S: number,
  layout: BoardLayout = computeBoardLayout(S),
): BoardFrame {
  const { track, homes, yards } = layout;
  const maxD = Math.max(...track.map((c) => Math.hypot(c.x, c.y)));
  const yardD = Math.max(...yards.flat().map((c) => Math.hypot(c.x, c.y)));
  const half = S === 4 ? 7.25 : Math.max(maxD, yardD + 0.2) + 0.95;

  // A cell's square is turned to its arm's axis, snapped to the few angles the
  // arms use, so neighbouring squares line up exactly.
  const allowed = Array.from({ length: S }, (_, k) => ((k * 360) / S) % 90);
  const snap = (a: number) => {
    const m = ((a % 90) + 90) % 90;
    let best = 0;
    let bestD = Infinity;
    for (const b of allowed) {
      const d = Math.min(Math.abs(m - b), 90 - Math.abs(m - b));
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  };
  const axes = homes.map((h) =>
    Math.atan2(h[HOME_COLUMN_LENGTH - 1]!.y, h[HOME_COLUMN_LENGTH - 1]!.x),
  );
  const trackAngles = track.map((c) => {
    const a = Math.atan2(c.y, c.x);
    let best = axes[0]!;
    let bestD = Infinity;
    for (const ax of axes) {
      const d = Math.abs(Math.atan2(Math.sin(a - ax), Math.cos(a - ax)));
      if (d < bestD) {
        bestD = d;
        best = ax;
      }
    }
    return snap(deg(best));
  });

  const homeAngles = homes.map((h) => {
    const outer = h[0]!;
    const inner = h[HOME_COLUMN_LENGTH - 1]!;
    return deg(Math.atan2(outer.y - inner.y, outer.x - inner.x));
  });

  const byId = new Map(track.map((c) => [c.id, c]));
  const entryAngles = homes.map((h, i) => {
    const seat = i + 1;
    const entryIndex = ((seat - 1) * CELLS_PER_ARM + S * CELLS_PER_ARM - 1) % (S * CELLS_PER_ARM);
    const entry = byId.get(`T/${entryIndex + 1}`)!;
    return deg(Math.atan2(h[0]!.y - entry.y, h[0]!.x - entry.x));
  });

  const nests = yards.map((y) => {
    const cx = y.reduce((a, p) => a + p.x, 0) / y.length;
    const cy = y.reduce((a, p) => a + p.y, 0) / y.length;
    const d = Math.hypot(y[1]!.x - y[0]!.x, y[1]!.y - y[0]!.y);
    return {
      cx,
      cy,
      side: d + (S === 4 ? 1.3 : 0.84),
      angle: deg(Math.atan2(y[1]!.y - y[0]!.y, y[1]!.x - y[0]!.x)),
    };
  });

  const leaves = homes.map((h) => {
    const inner = h[HOME_COLUMN_LENGTH - 1]!;
    const length = Math.hypot(inner.x, inner.y) - 0.66;
    return {
      angle: deg(Math.atan2(inner.y, inner.x)) + 90,
      length,
      width: Math.min(0.5, length * Math.tan(Math.PI / S) * 0.62),
    };
  });
  const inner0 = homes[0]![HOME_COLUMN_LENGTH - 1]!;

  return {
    half,
    viewBox: `${-half} ${-half} ${2 * half} ${2 * half}`,
    panel: S === 4 ? "square" : "circle",
    trackAngles,
    homeAngles,
    entryAngles,
    nests,
    socketRadius: S === 4 ? 0.4 : 0.36,
    leaves,
    centerRadius: Math.hypot(inner0.x, inner0.y) - 0.48,
  };
}
