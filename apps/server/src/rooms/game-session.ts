import type { GameState, ServerMessage, Cell } from "@ludo/shared";
import { DEFAULT_RULES, TIMINGS, parseCell, stepPath, startSquare } from "@ludo/shared";
import { resolveRoll } from "../game/actions/roll.js";
import { applyMove } from "../game/actions/move.js";
import { legalMoves } from "../game/validators/legal-moves.js";
import { createCryptoRng, type Rng } from "../game/rng/rng.js";
import { checkTerminal } from "../game/rules/terminal.js";
import { updateStandings, isGameOver } from "../game/rules/standings.js";
import { handleMissedTurn, applyKick } from "../game/actions/timeout.js";

export interface GameSession {
  state: GameState;
  rng: Rng;
  colorToSeat: Record<string, number>;
  seatMisses: Map<number, number>;
  lastRollAt: number | null;
  /**
   * Wall-clock deadline (epoch ms) for the current turn, as last broadcast to
   * clients. 0 when no timer is active. Replayed verbatim on reconnect/resync
   * so a rejoining client's countdown matches the still-running server timer
   * instead of being reset to a fresh, longer deadline.
   */
  turnDeadline: number;
  /** Dev-only undo stack: state snapshots taken at turn boundaries (before each roll/timeout). */
  history: GameState[];
  /** Dev-only: per-seat forced value for that seat's next roll, consumed once. */
  forcedRolls: Map<number, number>;
}

export function createGameSession(state: GameState): GameSession {
  const rng = createCryptoRng();
  const colorToSeat: Record<string, number> = {};
  for (const seat of state.seats) {
    colorToSeat[seat.color] = seat.index;
  }
  return {
    state,
    rng,
    colorToSeat,
    seatMisses: new Map(),
    lastRollAt: null,
    turnDeadline: 0,
    history: [],
    forcedRolls: new Map(),
  };
}

/** Max snapshots kept on the undo stack — bounds debug memory use. */
const MAX_HISTORY = 100;

/**
 * Push a deep copy of the current state onto the undo stack.
 *
 * Dev-only, like the stack itself: the sole reader is the `debug_undo` handler,
 * which is refused in production, so there the snapshots were written and never
 * read. That is not free — this runs on every roll and every turn timeout, and
 * each entry is a full clone of the game state held until the room dies.
 */
export function pushHistory(session: GameSession): void {
  if (process.env["NODE_ENV"] === "production") return;
  session.history.push(structuredClone(session.state));
  if (session.history.length > MAX_HISTORY) session.history.shift();
}

/** Dev-only: pop the last snapshot and restore it. Returns the restored state, or null if empty. */
export function undoLast(session: GameSession): GameState | null {
  const prev = session.history.pop();
  if (!prev) return null;
  session.state = prev;
  return prev;
}

const ROLL_HOLD_MS = TIMINGS.diceReveal + TIMINGS.diceShow;

export function getPendingRollHoldMs(session: GameSession, now = Date.now()): number {
  if (session.lastRollAt === null) return 0;
  return Math.max(0, ROLL_HOLD_MS - (now - session.lastRollAt));
}

function nextTurnDeadline(session: GameSession, now = Date.now()): number {
  const deadline = session.state.options.timerEnabled
    ? now + TIMINGS.turnTimeout + getPendingRollHoldMs(session, now) + TIMINGS.turnPass
    : 0;
  session.turnDeadline = deadline;
  return deadline;
}

/** Turn deadline for a freshly-started turn (game start, rematch, reconnect). 0 = no timer. */
export function startTurnDeadline(session: GameSession, now = Date.now()): number {
  const deadline = session.state.options.timerEnabled ? now + TIMINGS.turnTimeout : 0;
  session.turnDeadline = deadline;
  return deadline;
}

export function handleRoll(session: GameSession): ServerMessage[] {
  const { state, rng } = session;
  if (state.status !== "rolling") return [{ type: "error", message: "not-rolling" }];

  pushHistory(session);

  // Player acted — reset their miss counter
  session.seatMisses.set(state.activeSeat, 0);

  const forced = session.forcedRolls.get(state.activeSeat);
  if (forced !== undefined) session.forcedRolls.delete(state.activeSeat);
  const rollRules = {
    ...DEFAULT_RULES,
    consecutiveSixLimit: state.options.consecutiveSixLimitEnabled
      ? DEFAULT_RULES.consecutiveSixLimit
      : Infinity,
  };
  const outcome = resolveRoll(rng, state.consecutiveSixes, rollRules, forced);
  const rollAt = Date.now();
  state.diceValue = outcome.value;
  state.consecutiveSixes = outcome.newConsecutiveSixes;
  session.lastRollAt = rollAt;

  const messages: ServerMessage[] = [];
  messages.push({ type: "rolled", seat: state.activeSeat, value: outcome.value });

  if (outcome.forfeit) {
    // Three consecutive sixes — forfeit turn
    state.consecutiveSixes = 0;
    advanceTurn(session, messages);
    return messages;
  }

  // Check legal moves
  const seatTokens = state.tokens.filter((t) => session.colorToSeat[t.color] === state.activeSeat);
  const moves = legalMoves(
    seatTokens,
    outcome.value,
    state.activeSeat,
    state.seats.length,
    state.tokens,
    state.options.wallEnabled,
    state.options.startGuardEnabled,
  );

  if (moves.length === 0) {
    // No legal moves — auto-pass
    if (!outcome.extraTurn) {
      advanceTurn(session, messages);
    } else {
      // Bonus roll: a fresh turn for the same seat, so clear the dice like
      // advanceTurn does (and like the client does on every "turn").
      state.status = "rolling";
      state.diceValue = null;
      messages.push({
        type: "turn",
        seat: state.activeSeat,
        deadline: nextTurnDeadline(session, rollAt),
      });
    }
    return messages;
  }

  // A roll with legal moves always enters "moving" (the client does the same on
  // "rolled"), so handleMove — auto or picked — only ever runs after a roll.
  state.status = "moving";

  const activeIsBot = state.seats.find((s) => s.index === state.activeSeat)?.isBot ?? false;
  const shouldAutoMove = activeIsBot || state.options.autoMoveEnabled;

  if (moves.length === 1) {
    // Forced move — auto-pick for bots always, and for humans unless the
    // lobby disabled auto-move. When disabled, fall through to wait for a pick.
    if (shouldAutoMove) {
      return [...messages, ...handleMove(session, moves[0]!.tokenId)];
    }
  }

  // All available moves are yard deployments — all yard tokens are logically
  // identical (same destination), so auto-pick one without requiring selection.
  if (shouldAutoMove && moves.every((m) => m.from.startsWith("Y/"))) {
    return [...messages, ...handleMove(session, moves[0]!.tokenId)];
  }

  // Multiple non-equivalent moves (or auto-move off) — wait for pick.
  return messages;
}

export function handleMove(session: GameSession, tokenId: string): ServerMessage[] {
  const { state } = session;
  const messages: ServerMessage[] = [];

  if (state.status !== "moving") return [{ type: "error", message: "not-moving" }];

  const seatTokens = state.tokens.filter((t) => session.colorToSeat[t.color] === state.activeSeat);
  const moves = legalMoves(
    seatTokens,
    state.diceValue ?? 0,
    state.activeSeat,
    state.seats.length,
    state.tokens,
    state.options.wallEnabled,
    state.options.startGuardEnabled,
  );
  const move = moves.find((m) => m.tokenId === tokenId);
  if (!move) {
    return [{ type: "error", message: "illegal-move" }];
  }

  const path = computeMovePath(
    move.from,
    state.diceValue ?? 0,
    state.activeSeat,
    state.seats.length,
  );

  const result = applyMove(
    state.tokens,
    tokenId,
    move.to,
    state.activeSeat,
    state.seats.length,
    session.colorToSeat,
  );
  state.tokens = result.tokens;

  messages.push({ type: "moved", tokenId, to: move.to, path });

  if (result.captured) {
    const capturedToken = result.tokens.find((t) => t.id === result.captured);
    messages.push({ type: "captured", tokenId: result.captured, to: capturedToken!.cell });
  }

  // Check terminal conditions (seat finished / sole survivor)
  const terminal = checkTerminal(state.tokens, state.seats, state.standings);
  if (terminal.seatFinished !== null) {
    state.standings = updateStandings(state.standings, terminal.seatFinished);
  }

  // Check sole survivor after updating standings
  const activeCount = state.seats.filter((s) => s.state === "active").length;
  const remainingActive = state.seats.filter(
    (s) => s.state === "active" && !state.standings.includes(s.index),
  );
  if (remainingActive.length === 1 && state.standings.length < activeCount) {
    state.standings = updateStandings(state.standings, remainingActive[0]!.index);
  }

  if (isGameOver(state.standings, activeCount)) {
    state.status = "finished";
    messages.push({ type: "finished", standings: state.standings });
    return messages;
  }
  // The game goes on without the seat that just finished: tell everyone now.
  if (terminal.seatFinished !== null) {
    messages.push({ type: "placed", standings: [...state.standings] });
  }

  // Check for extra turn (rolled a 6 and no forfeit). A seat that just finished
  // has nothing left to move, so its bonus roll is dropped.
  const hadExtraTurn =
    state.diceValue === 6 &&
    state.consecutiveSixes > 0 &&
    !state.standings.includes(state.activeSeat);
  if (hadExtraTurn) {
    state.status = "rolling";
    state.diceValue = null;
    messages.push({
      type: "turn",
      seat: state.activeSeat,
      deadline: nextTurnDeadline(session),
    });
  } else {
    advanceTurn(session, messages);
  }

  return messages;
}

/**
 * Compute the per-cell path a token traverses for an applied move.
 *
 * For yard deploys the token jumps directly to its start square (single hop).
 * For track/home moves, returns every cell visited in order (excluding origin).
 */
function computeMovePath(from: Cell, dice: number, seat: number, S: number): Cell[] {
  const parsed = parseCell(from);
  if (parsed.kind === "yard") {
    return [startSquare(seat, S)];
  }
  return stepPath(from, dice, seat, S);
}

function advanceTurn(session: GameSession, messages: ServerMessage[]) {
  const { state } = session;
  const S = state.seats.length;
  let next = state.activeSeat;

  // Find next active seat (skip finished seats in standings)
  for (let i = 0; i < S; i++) {
    next = (next % S) + 1;
    const seat = state.seats.find((s) => s.index === next);
    if (seat?.state === "active" && !state.standings.includes(next)) break;
  }

  state.activeSeat = next;
  state.status = "rolling";
  state.diceValue = null;
  state.consecutiveSixes = 0;
  messages.push({ type: "turn", seat: next, deadline: nextTurnDeadline(session) });
}

/**
 * Handle a turn timeout: increment misses, possibly kick, then advance turn.
 */
export function handleTimeout(session: GameSession): ServerMessage[] {
  const { state } = session;
  const messages: ServerMessage[] = [];

  if (state.status === "finished") return [];

  // Bots never time out — the bot driver handles their turns.
  const activeSeat = state.seats.find((s) => s.index === state.activeSeat);
  if (activeSeat?.isBot) return [];

  pushHistory(session);

  const currentMisses = session.seatMisses.get(state.activeSeat) ?? 0;
  const missResult = handleMissedTurn(currentMisses, TIMINGS.kickAfterMisses);
  session.seatMisses.set(state.activeSeat, missResult.consecutiveMisses);

  if (missResult.shouldKick) {
    // Kick the player
    const seat = state.seats.find((s) => s.index === state.activeSeat);
    if (seat) {
      const kickResult = applyKick(state.tokens, seat.color);
      state.tokens = kickResult.tokens;
      seat.state = "vacant";
      messages.push({ type: "kicked", seat: state.activeSeat });

      // Check terminal after kick
      const remainingActive = state.seats.filter(
        (s) => s.state === "active" && !state.standings.includes(s.index),
      );

      if (remainingActive.length === 1) {
        state.standings = updateStandings(state.standings, remainingActive[0]!.index);
      }
      if (remainingActive.length <= 1) {
        state.status = "finished";
        messages.push({ type: "finished", standings: state.standings });
        return messages;
      }
    }
  }

  advanceTurn(session, messages);
  return messages;
}
