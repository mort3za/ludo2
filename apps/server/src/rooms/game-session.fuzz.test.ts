/**
 * Engine fuzz test: plays many full games through the real game-session API
 * with seeded randomness and checks the rules of docs/gameplay.md (§3, §4, §5)
 * after every single action.
 *
 * The default run plays one game per option mix, so the pre-commit suite stays
 * fast. For a deep run over every player count, option mix and N seeds:
 *   FUZZ_SEEDS=5 bunx vitest run game-session.fuzz
 */
import { describe, it } from "vitest";
import {
  CELLS_PER_ARM,
  HOME_COLUMN_LENGTH,
  TOKENS_PER_PLAYER,
  findBlocks,
  legalMoves,
  parseCell,
  startSquare,
} from "@ludo/shared";
import type { GameOptions, GameState, ServerMessage } from "@ludo/shared";
import { createGameSession, handleMove, handleRoll, handleTimeout } from "./game-session.js";
import type { GameSession } from "./game-session.js";
import { initGame } from "./init-game.js";
import { createRoom, type RoomMember } from "./room.js";
import { createSeededRng, type Rng } from "../game/rng/rng.js";

/** Extra seeds per (player count, option mix) for a deep run. 0 = default quick run only. */
const DEEP_SEEDS = Number(process.env["FUZZ_SEEDS"] ?? 0);
const MAX_ACTIONS = 20_000;
const TIMEOUT_CHANCE = 0.05;
const SIX_LIMIT = 3;

/**
 * A tiny `expect` look-alike. Vitest's `expect` is too slow for the hundreds of
 * thousands of checks one run makes; this one only builds a message on failure.
 */
function check(actual: unknown, message = "") {
  const fail = (want: string): never => {
    throw new Error(`${message}: expected ${want}, got ${JSON.stringify(actual)}`);
  };
  const num = actual as number;
  return {
    toBe: (want: unknown) => Object.is(actual, want) || fail(JSON.stringify(want)),
    toEqual: (want: []) => (actual as unknown[]).length === 0 || fail(JSON.stringify(want)),
    toBeLessThanOrEqual: (max: number) => num <= max || fail(`<= ${max}`),
    toBeGreaterThanOrEqual: (min: number) => num >= min || fail(`>= ${min}`),
    toBeGreaterThan: (min: number) => num > min || fail(`> ${min}`),
    toContain: (item: unknown) =>
      (actual as unknown[]).includes(item) || fail(`to contain ${item}`),
    toBeUndefined: () => actual === undefined || fail("undefined"),
    not: { toBeNull: () => actual !== null || fail("not null") },
  };
}

type Msg<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;

const OPTION_KEYS = [
  "wallEnabled",
  "autoMoveEnabled",
  "timerEnabled",
  "startGuardEnabled",
  "consecutiveSixLimitEnabled",
] as const satisfies readonly (keyof GameOptions)[];

/** All 32 on/off mixes of the five lobby options. */
function allOptionMixes(): GameOptions[] {
  return Array.from({ length: 2 ** OPTION_KEYS.length }, (_, bits) => {
    const options = {} as GameOptions;
    OPTION_KEYS.forEach((key, i) => (options[key] = Boolean(bits & (1 << i))));
    return options;
  });
}

function optionLabel(options: GameOptions): string {
  return OPTION_KEYS.filter((k) => options[k]).join("+") || "none";
}

function newGame(players: number, options: GameOptions, rng: Rng): GameSession {
  const room = createRoom("fuzz", 4, 0);
  room.options = { ...options };
  for (let i = 1; i <= players; i++) {
    const bot = rng.random() < 0.5;
    const member: RoomMember = {
      playerId: `p${i}`,
      name: `P${i}`,
      ready: true,
      kind: bot ? "bot" : "human",
      personality: bot ? "aggressor" : undefined,
    };
    room.members.set(member.playerId, member);
  }
  const session = createGameSession(initGame(room, "fuzz", rng));
  session.rng = rng;
  return session;
}

// ---------------------------------------------------------------------------
// Board helpers
// ---------------------------------------------------------------------------

function seatOf(state: GameState, color: string): number {
  return state.seats.find((s) => s.color === color)!.index;
}

/** Squares travelled from the yard: yard = -1, start square = 0, H/si/h = lap + h - 1. */
function progress(cell: string, seat: number, S: number): number {
  const parsed = parseCell(cell);
  const lap = S * CELLS_PER_ARM;
  if (parsed.kind === "yard") return -1;
  if (parsed.kind === "home") return lap - 1 + parsed.index;
  const start = (parseCell(startSquare(seat, S)) as { index: number }).index;
  return (parsed.index - start + lap) % lap;
}

function nextPlayableSeat(state: GameState, from: number): number {
  const S = state.seats.length;
  let next = from;
  for (let i = 0; i < S; i++) {
    next = (next % S) + 1;
    const seat = state.seats.find((s) => s.index === next)!;
    if (seat.state === "active" && !state.standings.includes(next)) return next;
  }
  throw new Error("no playable seat");
}

function seatLegalMoves(state: GameState, dice: number) {
  const color = state.seats.find((s) => s.index === state.activeSeat)!.color;
  return legalMoves(
    state.tokens.filter((t) => t.color === color),
    dice,
    state.activeSeat,
    state.seats.length,
    state.tokens,
    state.options.wallEnabled,
    state.options.startGuardEnabled,
  );
}

function allHome(state: GameState, seat: number): boolean {
  const color = state.seats.find((s) => s.index === seat)!.color;
  const tokens = state.tokens.filter((t) => t.color === color);
  return (
    tokens.length === TOKENS_PER_PLAYER && tokens.every((t) => parseCell(t.cell).kind === "home")
  );
}

// ---------------------------------------------------------------------------
// Invariants
// ---------------------------------------------------------------------------

/** Rules that must hold in every state, whatever action led there. */
function checkState(state: GameState): void {
  const S = state.seats.length;
  const lap = S * CELLS_PER_ARM;

  for (const seat of state.seats) {
    const count = state.tokens.filter((t) => t.color === seat.color).length;
    check(count, `token count of seat ${seat.index} (${seat.state})`).toBe(
      seat.state === "active" ? TOKENS_PER_PLAYER : 0,
    );
  }

  const homeCells = new Set<string>();
  const yardCells = new Set<string>();
  for (const token of state.tokens) {
    const parsed = parseCell(token.cell);
    const seat = seatOf(state, token.color);
    if (parsed.kind === "track") {
      check(parsed.index, `track index of ${token.id}`).toBeLessThanOrEqual(lap);
      continue;
    }
    check(parsed.seat, `${token.id} sits in another seat's ${parsed.kind}`).toBe(seat);
    const cells = parsed.kind === "home" ? homeCells : yardCells;
    check(cells.has(token.cell), `two tokens on ${token.cell}`).toBe(false);
    cells.add(token.cell);
  }

  if (state.options.wallEnabled) {
    const colorsByCell = new Map<string, Set<string>>();
    for (const t of state.tokens) {
      if (parseCell(t.cell).kind !== "track") continue;
      const set = colorsByCell.get(t.cell) ?? new Set();
      set.add(t.color);
      colorsByCell.set(t.cell, set);
    }
    for (const [cell, colors] of colorsByCell) {
      check(colors.size, `walls on, mixed colors on ${cell}`).toBe(1);
    }
  }

  check(new Set(state.standings).size, "standings unique").toBe(state.standings.length);
  for (const seat of state.standings) {
    check(state.seats.find((s) => s.index === seat)!.state, `placed seat ${seat}`).toBe("active");
  }

  const unplaced = state.seats.filter(
    (s) => s.state === "active" && !state.standings.includes(s.index),
  );
  if (state.status === "finished") {
    check(unplaced, "finished but a seat is not placed").toEqual([]);
    // Every placed seat but the last one finished by filling its home column.
    for (const seat of state.standings.slice(0, -1)) {
      check(allHome(state, seat), `placed seat ${seat} is not all home`).toBe(true);
    }
  } else {
    check(unplaced.length, "game runs with fewer than 2 seats").toBeGreaterThanOrEqual(2);
    for (const seat of state.standings) {
      check(allHome(state, seat), `placed seat ${seat} is not all home`).toBe(true);
    }
    const active = state.seats.find((s) => s.index === state.activeSeat)!;
    check(active.state, "active seat state").toBe("active");
    check(state.standings.includes(active.index), "active seat already placed").toBe(false);
    check(["rolling", "moving"]).toContain(state.status);
    if (state.status === "moving") check(state.diceValue).not.toBeNull();
  }
}

type Action = { kind: "roll" } | { kind: "move"; tokenId: string } | { kind: "timeout" };

/** Rules about the change from `prev` to `next` that one action made. */
function checkTransition(
  prev: GameState,
  next: GameState,
  action: Action,
  messages: ServerMessage[],
): void {
  const S = prev.seats.length;
  const errors = messages.filter((m) => m.type === "error");
  check(errors, `engine error for ${action.kind}`).toEqual([]);

  const rolled = messages.find((m): m is Msg<"rolled"> => m.type === "rolled");
  const moved = messages.filter((m): m is Msg<"moved"> => m.type === "moved");
  const captured = messages.filter((m): m is Msg<"captured"> => m.type === "captured");
  const kicked = messages.filter((m): m is Msg<"kicked"> => m.type === "kicked");

  check(moved.length, "at most one move per action").toBeLessThanOrEqual(1);
  check(captured.length, "at most one capture per action").toBeLessThanOrEqual(1);
  if (action.kind === "roll") check(rolled?.seat).toBe(prev.activeSeat);
  if (action.kind !== "roll") check(rolled).toBeUndefined();
  if (action.kind !== "timeout") check(kicked).toEqual([]);

  const dice = rolled?.value ?? prev.diceValue;
  const forfeit =
    action.kind === "roll" &&
    prev.options.consecutiveSixLimitEnabled &&
    dice === 6 &&
    prev.consecutiveSixes + 1 >= SIX_LIMIT;

  // -- Auto-resolve (§3.3) --------------------------------------------------
  if (action.kind === "roll" && !forfeit) {
    const moves = seatLegalMoves(prev, dice!);
    const activeSeat = prev.seats.find((s) => s.index === prev.activeSeat)!;
    const auto = activeSeat.isBot || prev.options.autoMoveEnabled;
    const autoResolves =
      moves.length > 0 &&
      auto &&
      (moves.length === 1 || moves.every((m) => parseCell(m.from).kind === "yard"));
    check(moved.length, `roll ${dice}: auto-move with ${moves.length} moves`).toBe(
      autoResolves ? 1 : 0,
    );
    if (moves.length > 0 && !autoResolves) {
      check(next.status, "waits for a pick").toBe("moving");
      check(next.activeSeat).toBe(prev.activeSeat);
      check(next.diceValue).toBe(dice);
      return;
    }
  }
  if (forfeit) check(moved, "third six moved a token").toEqual([]);

  // -- The move itself (§4) -------------------------------------------------
  const movedId = moved[0]?.tokenId;
  if (moved[0]) {
    const m = moved[0];
    const before = prev.tokens.find((t) => t.id === m.tokenId)!;
    const seat = seatOf(prev, before.color);
    check(seat, "moved a token of another seat").toBe(prev.activeSeat);
    check(m.path.at(-1), "path ends at destination").toBe(m.to);

    const from = progress(before.cell, seat, S);
    const to = progress(m.to, seat, S);
    if (from === -1) {
      check(dice, "deploy without a 6").toBe(6);
      check(m.to).toBe(startSquare(seat, S));
    } else {
      check(to - from, `${m.tokenId} ${before.cell} -> ${m.to} with ${dice}`).toBe(dice);
      check(m.path.length).toBe(dice);
      check(to, "overshoot past home square 4").toBeLessThanOrEqual(
        S * CELLS_PER_ARM - 1 + HOME_COLUMN_LENGTH,
      );
    }
    if (prev.options.wallEnabled) {
      const walls = findBlocks(prev.tokens);
      for (const cell of m.path) {
        const wall = walls.get(cell);
        check(wall === undefined || wall === before.color, `passed opponent wall ${cell}`).toBe(
          true,
        );
      }
    }

    // Capture (§4.3): exactly one other-color token on the landing track square.
    const others = prev.tokens.filter(
      (t) => t.cell === m.to && t.color !== before.color && t.id !== m.tokenId,
    );
    const shouldCapture = parseCell(m.to).kind === "track" && others.length === 1;
    check(captured.length, `capture on ${m.to} with ${others.length} others`).toBe(
      shouldCapture ? 1 : 0,
    );
    if (shouldCapture) {
      const victim = others[0]!;
      check(captured[0]!.tokenId).toBe(victim.id);
      const after = next.tokens.find((t) => t.id === victim.id)!;
      const yardCell = parseCell(after.cell);
      check(yardCell.kind).toBe("yard");
      check((yardCell as { seat: number }).seat).toBe(seatOf(prev, victim.color));
    }
  }

  // -- Nothing else moved ---------------------------------------------------
  const kickedColor = kicked[0] ? prev.seats.find((s) => s.index === kicked[0]!.seat)!.color : null;
  const capturedId = captured[0]?.tokenId;
  for (const token of prev.tokens) {
    if (token.id === movedId || token.id === capturedId) continue;
    const after = next.tokens.find((t) => t.id === token.id);
    if (token.color === kickedColor) {
      check(after, `kicked token ${token.id} still on board`).toBeUndefined();
      continue;
    }
    check(after?.cell, `${token.id} moved without a move`).toBe(token.cell);
  }

  // -- Kick (§5) ------------------------------------------------------------
  if (kicked[0]) {
    check(kicked[0].seat, "kicked a seat that was not on turn").toBe(prev.activeSeat);
    check(next.seats.find((s) => s.index === kicked[0]!.seat)!.state).toBe("vacant");
  }

  // -- Whose turn next (§3.5) -----------------------------------------------
  if (next.status === "finished") return;
  const placedNow = next.standings.includes(prev.activeSeat);
  const extraTurn =
    action.kind !== "timeout" && dice === 6 && !forfeit && !placedNow && kicked.length === 0;
  const expected = extraTurn ? prev.activeSeat : nextPlayableSeat(next, prev.activeSeat);
  check(next.activeSeat, `next seat after ${action.kind} (dice ${dice})`).toBe(expected);
  check(next.status).toBe("rolling");
}

// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------

function playGame(session: GameSession, rng: Rng): { actions: number } {
  for (let actions = 0; actions < MAX_ACTIONS; actions++) {
    const state = session.state;
    if (state.status === "finished") return { actions };

    const activeSeat = state.seats.find((s) => s.index === state.activeSeat)!;
    const canTimeOut = state.options.timerEnabled && !activeSeat.isBot;

    let action: Action;
    if (canTimeOut && rng.random() < TIMEOUT_CHANCE) action = { kind: "timeout" };
    else if (state.status === "rolling") action = { kind: "roll" };
    else {
      const moves = seatLegalMoves(state, state.diceValue!);
      check(moves.length, "moving status without legal moves").toBeGreaterThan(0);
      action = { kind: "move", tokenId: moves[Math.floor(rng.random() * moves.length)]!.tokenId };
    }

    const prev: GameState = {
      ...state,
      seats: state.seats.map((seat) => ({ ...seat })),
      tokens: state.tokens.map((token) => ({ ...token })),
      standings: [...state.standings],
    };
    const messages =
      action.kind === "roll"
        ? handleRoll(session)
        : action.kind === "move"
          ? handleMove(session, action.tokenId)
          : handleTimeout(session);

    checkTransition(prev, session.state, action, messages);
    checkState(session.state);
  }
  throw new Error(`game did not end in ${MAX_ACTIONS} actions`);
}

function runOne(players: number, options: GameOptions, seed: number): void {
  const rng = createSeededRng(seed);
  const session = newGame(players, options, rng);
  try {
    checkState(session.state);
    playGame(session, rng);
  } catch (error) {
    const where = `players=${players} options=${optionLabel(options)} seed=${seed}`;
    throw new Error(`${where}\n${(error as Error).message}`, { cause: error });
  }
}

describe("game engine fuzz", () => {
  const mixes = allOptionMixes();

  it("plays a full game under each option mix (2-8 players)", { timeout: 30_000 }, () => {
    mixes.forEach((options, mix) => runOne(2 + (mix % 7), options, mix));
  });

  it.runIf(DEEP_SEEDS > 0)(
    "deep run: every player count x option mix x seed",
    { timeout: 0 },
    () => {
      for (let players = 2; players <= 8; players++) {
        mixes.forEach((options, mix) => {
          for (let s = 1; s <= DEEP_SEEDS; s++)
            runOne(players, options, players * 100_000 + s * 64 + mix);
        });
      }
    },
  );
});
