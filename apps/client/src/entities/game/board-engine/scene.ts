/**
 * The board scene: everything the engine draws, in board units (cell pitch =
 * 1), already turned by the board rotation, with centers measured from the
 * board's top-left corner. Pure: game data in, drawing data out — no time, no
 * canvas, no DOM.
 */
import { HOME_COLUMN_LENGTH, TIMINGS, findBlocks, parseCell } from "@ludo/shared";
import type { Seat, Token } from "@ludo/shared";
import type { MovingPath } from "@/features/match/use-game-animation";
import {
  boardRotation,
  computeBoardFrame,
  computeBoardLayout,
  playerColorEdge,
  playerColorHex,
  rotatePoint,
} from "../board-geometry";
import type { BoardFrame, BoardLayout } from "../board-geometry";

export interface SceneInput {
  boardSize: number;
  localSeat?: number;
  tokens?: Token[];
  legalTokenIds?: string[];
  animatingTokenId?: string;
  hiddenStackBadgeCellId?: string;
  seats?: Seat[];
  /** Cells where the legal tokens would land, drawn as dashed ghosts. */
  ghostCells?: string[];
  /** Color of the ghosts (the local player's color). */
  ghostColor?: string;
  /** The move in progress: the token glides along it. */
  movingPath?: MovingPath | null;
  reducedMotion: boolean;
}

export interface Point {
  cx: number;
  cy: number;
}

export interface SceneToken extends Point {
  id: string;
  /** Token color name, for the accessible label. */
  colorName: string;
  color: string;
  edge: string;
  legal: boolean;
  /** 3 animating, 2 legal, 1 other. */
  z: number;
  /** The cell the token is drawn on (after the finished-token fan-out). */
  displayCell: string;
}

export interface SceneGlide {
  tokenId: string;
  nonce: number;
  /** Start cell, then every cell of the path. */
  points: Point[];
  /** On the `performance.now()` clock. */
  start: number;
  duration: number;
}

export interface SceneMark extends Point {
  cell: string;
  /** Screen rotation of the cell's rounded square, in degrees. */
  angle: number;
}

export interface SceneGhost extends SceneMark {
  /** Undefined: the painter uses the text color. */
  color: string | undefined;
}

export interface SceneWall extends SceneMark {
  color: string;
}

export interface SceneBadge extends Point {
  cell: string;
  count: number;
}

export interface SeatColor {
  base: string;
  edge: string;
}

/** What the static art depends on. */
export interface BoardGeometry {
  boardSize: number;
  rotation: number;
  layout: BoardLayout;
  frame: BoardFrame;
}

export interface Scene {
  /** Half the side of the board, in units. */
  half: number;
  panel: BoardFrame["panel"];
  geometry: BoardGeometry;
  /** By seat - 1. */
  seatColors: SeatColor[];
  /** In draw order: z ascending, input order inside one z. */
  tokens: SceneToken[];
  glide: SceneGlide | null;
  ghosts: SceneGhost[];
  walls: SceneWall[];
  badges: SceneBadge[];
  reducedMotion: boolean;
}

/** Stack offset: each extra token on a cell sits slightly higher, so all show. */
const STACK_LIFT = 0.09;
const FALLBACK_SEAT: SeatColor = { base: "#8a9180", edge: "#5d6457" };

interface ScreenCells {
  geometry: BoardGeometry;
  cells: Map<string, SceneMark>;
}

let lastScreenCells: ScreenCells | null = null;

/** Every cell's on-screen center. Depends on board size and rotation only, so the last one is reused. */
function screenCellsFor(boardSize: number, rotation: number): ScreenCells {
  const last = lastScreenCells;
  if (last && last.geometry.boardSize === boardSize && last.geometry.rotation === rotation) {
    return last;
  }
  const layout = computeBoardLayout(boardSize);
  const frame = computeBoardFrame(boardSize, layout);
  const cells = new Map<string, SceneMark>();
  const put = (id: string, x: number, y: number, angle: number) => {
    const p = rotatePoint(x, y, rotation);
    cells.set(id, {
      cell: id,
      cx: p.x + frame.half,
      cy: p.y + frame.half,
      angle: angle + rotation,
    });
  };
  layout.track.forEach((c, i) => put(c.id, c.x, c.y, frame.trackAngles[i]!));
  layout.homes.forEach((home, i) => home.forEach((c) => put(c.id, c.x, c.y, frame.homeAngles[i]!)));
  layout.yards.forEach((yard) => yard.forEach((c) => put(c.id, c.x, c.y, 0)));
  return (lastScreenCells = { geometry: { boardSize, rotation, layout, frame }, cells });
}

/**
 * Finished tokens (those that reached H/seat/L) share one logical cell. Fan
 * them out across free squares of the home column so they don't stack.
 */
function homeDisplayOverrides(tokens: Token[]): Map<string, string> {
  const occupied = new Map<number, Set<number>>();
  const finished = new Map<number, Token[]>();

  for (const token of tokens) {
    const p = parseCell(token.cell);
    if (p.kind !== "home") continue;
    if (p.index < HOME_COLUMN_LENGTH) {
      let set = occupied.get(p.seat);
      if (!set) occupied.set(p.seat, (set = new Set()));
      set.add(p.index);
    } else {
      let group = finished.get(p.seat);
      if (!group) finished.set(p.seat, (group = []));
      group.push(token);
    }
  }

  const overrides = new Map<string, string>();
  for (const [seat, group] of finished) {
    const taken = occupied.get(seat) ?? new Set<number>();
    let slot = HOME_COLUMN_LENGTH;
    for (const token of group) {
      while (slot > 0 && taken.has(slot)) slot -= 1;
      overrides.set(token.id, `H/${seat}/${slot > 0 ? slot : HOME_COLUMN_LENGTH}`);
      slot -= 1;
    }
  }
  return overrides;
}

export function computeBoardScene(input: SceneInput): Scene {
  const tokens = input.tokens ?? [];
  const rotation = boardRotation(input.boardSize, input.localSeat);
  const { geometry, cells } = screenCellsFor(input.boardSize, rotation);
  const legalSet = new Set(input.legalTokenIds ?? []);
  const overrides = homeDisplayOverrides(tokens);

  const displayCellOf = (token: Token) => overrides.get(token.id) ?? token.cell;
  const centerOf = (cell: string): SceneMark =>
    cells.get(cell) ?? { cell, cx: 0.5, cy: 0.5, angle: 0 };

  // The animating token is left out of the groups: mid-move it hops across
  // cells (some held by opponents), and counting it there would flash a stack
  // badge and nudge the resting tokens.
  const settledGroups = new Map<string, Token[]>();
  for (const token of tokens) {
    if (token.id === input.animatingTokenId) continue;
    const cell = displayCellOf(token);
    let group = settledGroups.get(cell);
    if (!group) settledGroups.set(cell, (group = []));
    group.push(token);
  }

  // The token being moved rests at its destination; the glide carries it there.
  const move = input.movingPath;
  const pinned =
    move && move.tokenId === input.animatingTokenId && !input.reducedMotion ? move : null;

  const sceneTokens = tokens.map((token): SceneToken => {
    const isPinned = pinned?.tokenId === token.id;
    const cell = isPinned ? pinned!.path.at(-1)! : displayCellOf(token);
    const center = centerOf(cell);
    const group = settledGroups.get(cell);
    const stackIndex = group ? Math.max(0, group.indexOf(token)) : 0;
    const legal = legalSet.has(token.id);
    const animating = token.id === input.animatingTokenId;
    return {
      id: token.id,
      colorName: token.color,
      color: playerColorHex(token.color),
      edge: playerColorEdge(token.color),
      cx: center.cx,
      cy: center.cy - stackIndex * STACK_LIFT,
      legal,
      z: animating ? 3 : legal ? 2 : 1,
      displayCell: cell,
    };
  });
  // Array.sort is stable, so equal z keeps the input order (like DOM z-index).
  sceneTokens.sort((a, b) => a.z - b.z);

  const glide: SceneGlide | null = pinned && {
    tokenId: pinned.tokenId,
    nonce: pinned.nonce,
    points: [pinned.from, ...pinned.path].map((cell) => {
      const c = centerOf(cell);
      return { cx: c.cx, cy: c.cy };
    }),
    start: pinned.startAt,
    // One TIMINGS.tokenStep per hop, so it matches the hop timers and their step sounds.
    duration: pinned.path.length * TIMINGS.tokenStep,
  };

  const badges = [...settledGroups]
    .filter(([cell, group]) => group.length >= 2 && cell !== input.hiddenStackBadgeCellId)
    .map(([cell, group]): SceneBadge => {
      const c = centerOf(cell);
      return { cell, count: group.length, cx: c.cx + 0.34, cy: c.cy - 0.38 };
    });

  const settled = tokens.filter((token) => token.id !== input.animatingTokenId);
  const walls = [...findBlocks(settled)].map(([cell, color]): SceneWall => {
    const c = centerOf(cell);
    return { ...c, cell, color: playerColorHex(color) };
  });

  const ghosts = (input.ghostCells ?? []).map((cell): SceneGhost => {
    const c = centerOf(cell);
    return { ...c, cell, color: input.ghostColor };
  });

  const seatColors = Array.from({ length: input.boardSize }, (_, i): SeatColor => {
    const seat = input.seats?.find((s) => s.index === i + 1);
    return seat
      ? { base: playerColorHex(seat.color), edge: playerColorEdge(seat.color) }
      : FALLBACK_SEAT;
  });

  return {
    half: geometry.frame.half,
    panel: geometry.frame.panel,
    geometry,
    seatColors,
    tokens: sceneTokens,
    glide,
    ghosts,
    walls,
    badges,
    reducedMotion: input.reducedMotion,
  };
}
