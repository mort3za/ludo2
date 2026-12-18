import { describe, it, expect, vi } from "vitest";
import { createGameSession, handleRoll, handleMove, handleTimeout } from "./game-session.js";
import type { GameState, Seat, Token } from "@ludo/shared";
import { TIMINGS } from "@ludo/shared";
import { makeState as buildState } from "../test/make-state.js";

function makeState(overrides: Partial<GameState> = {}): GameState {
  return buildState({ gameId: "test-game", ...overrides });
}

/** A token resting on a distinct home cell (no stacking — one token per cell). */
function homeToken(seat: number, index: number, color: "blue" | "red"): Token {
  return { id: `${seat}-h${index}`, color, cell: `H/${seat}/${index}` };
}

/**
 * Seat 1's entry square (its last walkable track cell before home), so a roll
 * of 1 lands exactly on the last empty home cell H/1/1 (deepest cells fill
 * first). Derived per board size: entry = T/(S*11).
 */
function entryApproach(S: number): string {
  return `T/${S * 11}`;
}

describe("handleMove — standings and finished", () => {
  it("updates standings when a seat finishes all tokens", () => {
    // Seat 1 (2-seat game) has the 3 deepest home cells filled; the last token
    // approaches from the track and a roll of 1 lands on the final empty cell H/1/1.
    const tokens: Token[] = [
      homeToken(1, 2, "blue"),
      homeToken(1, 3, "blue"),
      homeToken(1, 4, "blue"),
      { id: "1-4", color: "blue", cell: entryApproach(2) },
      // Seat 2 tokens in yard
      { id: "2-1", color: "red", cell: "Y/2/1" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({
      tokens,
      activeSeat: 1,
      status: "moving",
      diceValue: 1,
    });

    const session = createGameSession(state);
    handleMove(session, "1-4");

    // Seat 1 should be in standings
    expect(session.state.standings).toContain(1);
  });

  it("emits finished when only one active seat remains (2-seat game)", () => {
    // Seat 1 finishes all tokens → seat 2 is sole survivor → game over
    const tokens: Token[] = [
      homeToken(1, 2, "blue"),
      homeToken(1, 3, "blue"),
      homeToken(1, 4, "blue"),
      { id: "1-4", color: "blue", cell: entryApproach(2) },
      { id: "2-1", color: "red", cell: "Y/2/1" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({
      tokens,
      activeSeat: 1,
      status: "moving",
      diceValue: 1,
    });

    const session = createGameSession(state);
    const msgs = handleMove(session, "1-4");

    // standings should be [1, 2] — seat 1 finished, seat 2 auto-placed as sole survivor
    expect(session.state.standings).toEqual([1, 2]);
    expect(session.state.status).toBe("finished");

    const finishedMsg = msgs.find((m) => m.type === "finished");
    expect(finishedMsg).toBeDefined();
    expect(finishedMsg).toEqual({ type: "finished", standings: [1, 2] });
  });

  it("does not emit finished if other seats still playing", () => {
    // 3-seat game: seat 1 finishes, seats 2 & 3 still active
    const seats: Seat[] = [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
    ];
    const tokens: Token[] = [
      homeToken(1, 2, "blue"),
      homeToken(1, 3, "blue"),
      homeToken(1, 4, "blue"),
      { id: "1-4", color: "blue", cell: entryApproach(3) },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
      { id: "3-1", color: "green", cell: "T/27" },
      { id: "3-2", color: "green", cell: "Y/3/2" },
      { id: "3-3", color: "green", cell: "Y/3/3" },
      { id: "3-4", color: "green", cell: "Y/3/4" },
    ];

    const state = makeState({
      seats,
      tokens,
      activeSeat: 1,
      status: "moving",
      diceValue: 1,
    });

    const session = createGameSession(state);
    const msgs = handleMove(session, "1-4");

    // Seat 1 is in standings, but game continues
    expect(session.state.standings).toEqual([1]);
    expect(session.state.status).not.toBe("finished");

    const finishedMsg = msgs.find((m) => m.type === "finished");
    expect(finishedMsg).toBeUndefined();
    // Everyone is told at once that seat 1 is placed, before the next turn.
    expect(msgs.map((m) => m.type)).toEqual(["moved", "placed", "turn"]);
    expect(msgs.find((m) => m.type === "placed")).toEqual({ type: "placed", standings: [1] });

    // Turn should advance (skip seat 1 since it finished)
    const turnMsg = msgs.find((m) => m.type === "turn");
    expect(turnMsg).toBeDefined();
  });

  it("passes the turn on when a seat finishes with a 6 (no bonus roll)", () => {
    // 3-seat game: seat 1 finishes with a 6 — the bonus roll must not go to a
    // seat that has no tokens left to move.
    const seats: Seat[] = [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
    ];
    const tokens: Token[] = [
      homeToken(1, 1, "blue"),
      homeToken(1, 2, "blue"),
      homeToken(1, 3, "blue"),
      // T/31 + 6 steps on a 33-cell track → T/32, T/33 (entry), H/1/1..H/1/4.
      { id: "1-4", color: "blue", cell: "T/31" },
      { id: "2-1", color: "red", cell: "Y/2/1" },
      { id: "3-1", color: "green", cell: "Y/3/1" },
    ];

    const state = makeState({
      seats,
      tokens,
      activeSeat: 1,
      status: "moving",
      diceValue: 6,
      consecutiveSixes: 1,
    });

    const session = createGameSession(state);
    const msgs = handleMove(session, "1-4");

    expect(session.state.standings).toEqual([1]);
    expect(session.state.activeSeat).toBe(2);
    expect(msgs.find((m) => m.type === "turn")).toMatchObject({ seat: 2 });
  });

  it("skips finished seats in turn advancement", () => {
    // 3-seat game, seat 1 already finished, seat 2 moves
    const seats: Seat[] = [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
    ];
    const tokens: Token[] = [
      homeToken(1, 1, "blue"),
      homeToken(1, 2, "blue"),
      homeToken(1, 3, "blue"),
      homeToken(1, 4, "blue"),
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
      { id: "3-1", color: "green", cell: "T/27" },
      { id: "3-2", color: "green", cell: "Y/3/2" },
      { id: "3-3", color: "green", cell: "Y/3/3" },
      { id: "3-4", color: "green", cell: "Y/3/4" },
    ];

    const state = makeState({
      seats,
      tokens,
      activeSeat: 2,
      status: "moving",
      diceValue: 3,
      standings: [1],
    });

    const session = createGameSession(state);
    const msgs = handleMove(session, "2-1");

    // Turn should go to seat 3 (skipping finished seat 1)
    const turnMsg = msgs.find((m) => m.type === "turn");
    expect(turnMsg).toBeDefined();
    if (turnMsg && turnMsg.type === "turn") {
      expect(turnMsg.seat).toBe(3);
    }
  });
});

describe("handleMove — capture", () => {
  it("emits captured message with the new yard cell", () => {
    // Blue on T/5, red on T/8 — blue rolls 3 and captures red
    const tokens: Token[] = [
      { id: "b1", color: "blue", cell: "T/5" },
      { id: "r1", color: "red", cell: "T/8" },
      { id: "r2", color: "red", cell: "Y/2/1" },
      { id: "r3", color: "red", cell: "Y/2/2" },
      { id: "r4", color: "red", cell: "Y/2/3" },
    ];
    const state = makeState({ tokens, activeSeat: 1, status: "moving", diceValue: 3 });
    const session = createGameSession(state);
    const msgs = handleMove(session, "b1");

    const capturedMsg = msgs.find((m) => m.type === "captured");
    expect(capturedMsg).toBeDefined();
    if (capturedMsg && capturedMsg.type === "captured") {
      expect(capturedMsg.tokenId).toBe("r1");
      expect(capturedMsg.to).toMatch(/^Y\/2\//);
    }
  });

  it("captures a token standing on a start square", () => {
    const tokens: Token[] = [
      { id: "b1", color: "blue", cell: "Y/1/1" },
      { id: "r1", color: "red", cell: "T/1" },
      { id: "r2", color: "red", cell: "Y/2/1" },
      { id: "r3", color: "red", cell: "Y/2/2" },
      { id: "r4", color: "red", cell: "Y/2/3" },
    ];
    const state = makeState({ tokens, activeSeat: 1, status: "moving", diceValue: 6 });
    const session = createGameSession(state);
    const msgs = handleMove(session, "b1");

    const capturedMsg = msgs.find((m) => m.type === "captured");
    expect(capturedMsg).toBeDefined();
    if (capturedMsg && capturedMsg.type === "captured") {
      expect(capturedMsg.tokenId).toBe("r1");
      expect(capturedMsg.to).toMatch(/^Y\/2\//);
    }
  });
});

describe("handleTimeout", () => {
  it("advances turn on timeout", () => {
    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "T/1" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({ tokens, activeSeat: 1, status: "rolling" });
    const session = createGameSession(state);

    const msgs = handleTimeout(session);
    const turnMsg = msgs.find((m) => m.type === "turn");
    expect(turnMsg).toBeDefined();
    if (turnMsg && turnMsg.type === "turn") {
      expect(turnMsg.seat).toBe(2);
    }
  });

  it("increments miss counter each timeout", () => {
    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "T/1" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({ tokens, activeSeat: 1, status: "rolling" });
    const session = createGameSession(state);

    handleTimeout(session);
    expect(session.seatMisses.get(1)).toBe(1);
  });

  it("kicks after 3 consecutive timeouts (2-seat game → finished)", () => {
    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "T/1" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({ tokens, activeSeat: 1, status: "rolling" });
    const session = createGameSession(state);

    // Set miss counter to 2 (one more to kick)
    session.seatMisses.set(1, 2);

    const msgs = handleTimeout(session);

    const kickedMsg = msgs.find((m) => m.type === "kicked");
    expect(kickedMsg).toBeDefined();
    if (kickedMsg && kickedMsg.type === "kicked") {
      expect(kickedMsg.seat).toBe(1);
    }

    // With only 2 seats, kicking seat 1 → seat 2 sole survivor → finished
    expect(session.state.status).toBe("finished");
    const finishedMsg = msgs.find((m) => m.type === "finished");
    expect(finishedMsg).toBeDefined();
  });

  it("kick in 3-seat game advances turn to next active seat", () => {
    const seats: Seat[] = [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
    ];
    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "T/1" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
      { id: "3-1", color: "green", cell: "T/27" },
      { id: "3-2", color: "green", cell: "Y/3/2" },
      { id: "3-3", color: "green", cell: "Y/3/3" },
      { id: "3-4", color: "green", cell: "Y/3/4" },
    ];

    const state = makeState({ seats, tokens, activeSeat: 1, status: "rolling" });
    const session = createGameSession(state);
    session.seatMisses.set(1, 2);

    const msgs = handleTimeout(session);

    const kickedMsg = msgs.find((m) => m.type === "kicked");
    expect(kickedMsg).toBeDefined();

    // Game continues — turn advances to seat 2
    expect(session.state.status).not.toBe("finished");
    const turnMsg = msgs.find((m) => m.type === "turn");
    expect(turnMsg).toBeDefined();
    if (turnMsg && turnMsg.type === "turn") {
      expect(turnMsg.seat).toBe(2);
    }
  });
});

describe("auto-move option (single legal move)", () => {
  // One blue token on the track, the rest in the yard; with a roll of 3 only the
  // track token can move, so there is exactly one legal move.
  const singleMoveTokens: Token[] = [
    { id: "1-1", color: "blue", cell: "T/5" },
    { id: "1-2", color: "blue", cell: "Y/1/2" },
    { id: "1-3", color: "blue", cell: "Y/1/3" },
    { id: "1-4", color: "blue", cell: "Y/1/4" },
    { id: "2-1", color: "red", cell: "T/14" },
    { id: "2-2", color: "red", cell: "Y/2/2" },
    { id: "2-3", color: "red", cell: "Y/2/3" },
    { id: "2-4", color: "red", cell: "Y/2/4" },
  ];

  it("auto-picks the only move for a human when auto-move is on (default)", () => {
    const state = makeState({ tokens: singleMoveTokens, activeSeat: 1, status: "rolling" });
    const session = createGameSession(state);
    session.rng = { random: () => 0.5, rollDie: () => 3 };

    const msgs = handleRoll(session);

    expect(msgs.some((m) => m.type === "moved")).toBe(true);
    expect(session.state.status).not.toBe("moving");
  });

  it("waits for a human pick when auto-move is off", () => {
    const state = makeState({
      tokens: singleMoveTokens,
      activeSeat: 1,
      status: "rolling",
      options: {
        wallEnabled: false,
        autoMoveEnabled: false,
        timerEnabled: true,
        startGuardEnabled: false,
        consecutiveSixLimitEnabled: false,
      },
    });
    const session = createGameSession(state);
    session.rng = { random: () => 0.5, rollDie: () => 3 };

    const msgs = handleRoll(session);

    expect(msgs.some((m) => m.type === "moved")).toBe(false);
    expect(session.state.status).toBe("moving");
  });

  it("still auto-picks for a bot even when auto-move is off", () => {
    const state = makeState({
      seats: [
        { index: 1, state: "active", color: "blue", playerId: "p1", isBot: true },
        { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      ],
      tokens: singleMoveTokens,
      activeSeat: 1,
      status: "rolling",
      options: {
        wallEnabled: false,
        autoMoveEnabled: false,
        timerEnabled: true,
        startGuardEnabled: false,
        consecutiveSixLimitEnabled: false,
      },
    });
    const session = createGameSession(state);
    session.rng = { random: () => 0.5, rollDie: () => 3 };

    const msgs = handleRoll(session);

    expect(msgs.some((m) => m.type === "moved")).toBe(true);
    expect(session.state.status).not.toBe("moving");
  });
});

describe("turn timing", () => {
  it("extends the next turn deadline while a no-move roll is still visible", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T00:00:01.000Z"));

    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "Y/1/1" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({
      tokens,
      activeSeat: 1,
      status: "rolling",
      options: {
        wallEnabled: false,
        autoMoveEnabled: true,
        timerEnabled: true,
        startGuardEnabled: false,
        consecutiveSixLimitEnabled: false,
      },
    });
    const session = createGameSession(state);
    session.rng = { random: () => 0.5, rollDie: () => 3 };

    const msgs = handleRoll(session);
    const turnMsg = msgs.find((msg) => msg.type === "turn");

    expect(turnMsg).toBeDefined();
    if (turnMsg && turnMsg.type === "turn") {
      expect(turnMsg.deadline).toBe(
        Date.now() + TIMINGS.turnTimeout + TIMINGS.diceReveal + TIMINGS.diceShow + TIMINGS.turnPass,
      );
    }

    vi.useRealTimers();
  });

  it("preserves only the remaining dice hold when a move ends the turn quickly", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-25T00:00:01.000Z"));

    const tokens: Token[] = [
      { id: "1-1", color: "blue", cell: "T/5" },
      { id: "1-2", color: "blue", cell: "Y/1/2" },
      { id: "1-3", color: "blue", cell: "Y/1/3" },
      { id: "1-4", color: "blue", cell: "Y/1/4" },
      { id: "2-1", color: "red", cell: "T/14" },
      { id: "2-2", color: "red", cell: "Y/2/2" },
      { id: "2-3", color: "red", cell: "Y/2/3" },
      { id: "2-4", color: "red", cell: "Y/2/4" },
    ];

    const state = makeState({
      tokens,
      activeSeat: 1,
      status: "moving",
      diceValue: 3,
      options: {
        wallEnabled: false,
        autoMoveEnabled: true,
        timerEnabled: true,
        startGuardEnabled: false,
        consecutiveSixLimitEnabled: false,
      },
    });
    const session = createGameSession(state);
    session.lastRollAt = Date.now();

    // Move 400ms into the dice hold, so only the rest of it should be added.
    const elapsedSinceRollMs = 400;
    vi.setSystemTime(new Date("2026-05-25T00:00:01.400Z"));

    const msgs = handleMove(session, "1-1");
    const turnMsg = msgs.find((msg) => msg.type === "turn");

    expect(turnMsg).toBeDefined();
    if (turnMsg && turnMsg.type === "turn") {
      const remainingHoldMs = TIMINGS.diceReveal + TIMINGS.diceShow - elapsedSinceRollMs;
      expect(turnMsg.deadline).toBe(
        Date.now() + TIMINGS.turnTimeout + remainingHoldMs + TIMINGS.turnPass,
      );
    }

    vi.useRealTimers();
  });
});

describe("turn flow — dice and status stay in step with the client", () => {
  // Seat 1 can do nothing with a 6: three tokens sit too deep in the home
  // column, and the yard token cannot deploy onto red's wall on T/1.
  const noMoveOnSix: Token[] = [
    { id: "1-1", color: "blue", cell: "H/1/1" },
    { id: "1-2", color: "blue", cell: "H/1/3" },
    { id: "1-3", color: "blue", cell: "H/1/4" },
    { id: "1-4", color: "blue", cell: "Y/1/4" },
    { id: "2-1", color: "red", cell: "T/1" },
    { id: "2-2", color: "red", cell: "T/1" },
    { id: "2-3", color: "red", cell: "Y/2/3" },
    { id: "2-4", color: "red", cell: "Y/2/4" },
  ];

  it("a 6 with no legal move keeps the turn and clears the dice, like any new turn", () => {
    const state = makeState({
      tokens: noMoveOnSix,
      options: { ...makeState().options, wallEnabled: true },
    });
    const session = createGameSession(state);
    session.forcedRolls.set(1, 6);

    const msgs = handleRoll(session);

    expect(msgs.map((m) => m.type)).toEqual(["rolled", "turn"]);
    expect(session.state.activeSeat).toBe(1);
    expect(session.state.status).toBe("rolling");
    // The client clears its dice on every "turn" (applyTurn); a reconnect
    // snapshot must match that, not show a stale 6.
    expect(session.state.diceValue).toBeNull();
  });

  it("refuses a move while the seat still has to roll, whatever diceValue says", () => {
    const state = makeState({
      tokens: [
        { id: "1-1", color: "blue", cell: "T/5" },
        { id: "2-1", color: "red", cell: "Y/2/1" },
      ],
      status: "rolling",
      diceValue: 6,
    });
    const session = createGameSession(state);

    const msgs = handleMove(session, "1-1");

    expect(msgs).toEqual([{ type: "error", message: "not-moving" }]);
    expect(session.state.tokens.find((t) => t.id === "1-1")!.cell).toBe("T/5");
  });

  it("auto-deploys when every legal move is a yard deploy", () => {
    const state = makeState({
      tokens: [
        { id: "1-1", color: "blue", cell: "Y/1/1" },
        { id: "1-2", color: "blue", cell: "Y/1/2" },
        { id: "2-1", color: "red", cell: "Y/2/1" },
      ],
    });
    const session = createGameSession(state);
    session.forcedRolls.set(1, 6);

    const msgs = handleRoll(session);

    const moved = msgs.find((m) => m.type === "moved");
    expect(moved).toMatchObject({ to: "T/1" });
    expect(session.state.status).toBe("rolling");
    expect(session.state.activeSeat).toBe(1);
  });

  it("the third 6 in a row is void even when a move exists, and the turn passes", () => {
    const state = makeState({
      tokens: [
        { id: "1-1", color: "blue", cell: "T/5" },
        { id: "2-1", color: "red", cell: "Y/2/1" },
      ],
      consecutiveSixes: 2,
      options: { ...makeState().options, consecutiveSixLimitEnabled: true },
    });
    const session = createGameSession(state);
    session.forcedRolls.set(1, 6);

    const msgs = handleRoll(session);

    expect(msgs.map((m) => m.type)).toEqual(["rolled", "turn"]);
    expect(session.state.activeSeat).toBe(2);
    expect(session.state.tokens.find((t) => t.id === "1-1")!.cell).toBe("T/5");
    expect(session.state.consecutiveSixes).toBe(0);
  });
});

describe("handleTimeout — missed turns and kicks (gameplay §5)", () => {
  // A fresh array each call: a kick sets `seat.state` in place.
  const threeSeats = (): Seat[] => [
    { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
    { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
    { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
  ];
  const yardTokens = (seat: number, color: Token["color"]): Token[] =>
    [1, 2, 3, 4].map((i) => ({ id: `${seat}-${i}`, color, cell: `Y/${seat}/${i}` }));

  it("skips a turn that waits for a pick: no auto-move, one miss, next seat", () => {
    const state = makeState({
      tokens: [
        { id: "1-1", color: "blue", cell: "T/5" },
        { id: "1-2", color: "blue", cell: "T/8" },
        ...yardTokens(2, "red"),
      ],
      status: "moving",
      diceValue: 3,
    });
    const session = createGameSession(state);

    const msgs = handleTimeout(session);

    expect(msgs.map((m) => m.type)).toEqual(["turn"]);
    expect(session.state.tokens.find((t) => t.id === "1-1")!.cell).toBe("T/5");
    expect(session.state.tokens.find((t) => t.id === "1-2")!.cell).toBe("T/8");
    expect(session.seatMisses.get(1)).toBe(1);
    expect(session.state.activeSeat).toBe(2);
    expect(session.state.diceValue).toBeNull();
  });

  it("a roll resets the counter, so a kick needs 3 misses in a row again", () => {
    const state = makeState({ tokens: [...yardTokens(1, "blue"), ...yardTokens(2, "red")] });
    const session = createGameSession(state);
    session.seatMisses.set(1, 2);

    session.forcedRolls.set(1, 3); // no legal move: a pass, not a miss
    handleRoll(session);
    expect(session.seatMisses.get(1)).toBe(0);

    for (let miss = 1; miss <= 2; miss++) {
      session.state.activeSeat = 1;
      session.state.status = "rolling";
      handleTimeout(session);
      expect(session.state.seats[0]!.state).toBe("active");
    }
    session.state.activeSeat = 1;
    session.state.status = "rolling";
    const msgs = handleTimeout(session);
    expect(msgs.some((m) => m.type === "kicked")).toBe(true);
  });

  it("a kick that leaves one unplaced seat places it after the seats already placed", () => {
    const home = (seat: number, color: Token["color"]): Token[] =>
      [1, 2, 3, 4].map((i) => ({ id: `${seat}-${i}`, color, cell: `H/${seat}/${i}` }));
    const state = makeState({
      seats: threeSeats(),
      tokens: [...yardTokens(1, "blue"), ...home(2, "red"), ...yardTokens(3, "green")],
      standings: [2],
    });
    const session = createGameSession(state);
    session.seatMisses.set(1, 2);

    const msgs = handleTimeout(session);

    expect(msgs.map((m) => m.type)).toEqual(["kicked", "finished"]);
    expect(session.state.status).toBe("finished");
    expect(session.state.standings).toEqual([2, 3]);
    expect(session.state.tokens.some((t) => t.color === "blue")).toBe(false);
    expect(session.state.seats[0]!.state).toBe("vacant");
  });

  it("turn order skips the vacant seat from then on", () => {
    const state = makeState({
      seats: threeSeats(),
      tokens: [...yardTokens(1, "blue"), ...yardTokens(2, "red"), ...yardTokens(3, "green")],
      activeSeat: 2,
    });
    const session = createGameSession(state);
    session.seatMisses.set(2, 2);
    handleTimeout(session); // seat 2 kicked → seat 3

    session.forcedRolls.set(3, 2); // no legal move → pass
    const msgs = handleRoll(session);

    expect(msgs.find((m) => m.type === "turn")).toMatchObject({ seat: 1 });
    session.forcedRolls.set(1, 2);
    expect(handleRoll(session).find((m) => m.type === "turn")).toMatchObject({ seat: 3 });
  });

  it("a bot turn never times out", () => {
    const state = makeState({
      seats: [
        { index: 1, state: "active", color: "blue", playerId: "b1", isBot: true },
        { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      ],
      tokens: [...yardTokens(1, "blue"), ...yardTokens(2, "red")],
    });
    const session = createGameSession(state);

    expect(handleTimeout(session)).toEqual([]);
    expect(session.seatMisses.get(1)).toBeUndefined();
    expect(session.state.activeSeat).toBe(1);
  });

  it("the next turn's deadline is 30 s plus the turn-change hold", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    try {
      const state = makeState({
        tokens: [...yardTokens(1, "blue"), ...yardTokens(2, "red")],
        options: { ...makeState().options, timerEnabled: true },
      });
      const session = createGameSession(state);

      const turn = handleTimeout(session).find((m) => m.type === "turn");

      expect(turn).toMatchObject({
        seat: 2,
        deadline: 1_000_000 + TIMINGS.turnTimeout + TIMINGS.turnPass,
      });
      expect(session.turnDeadline).toBe(1_000_000 + TIMINGS.turnTimeout + TIMINGS.turnPass);
    } finally {
      vi.useRealTimers();
    }
  });
});
