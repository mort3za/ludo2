/**
 * Contract test for "the server decides, the client draws": play real games on
 * the server engine, feed every server message to the real client composable
 * (useGameAnimation), and check after each action that the state the client
 * built from the messages equals the server's state. A reconnect snapshot
 * must never show the player something different from what they watched.
 *
 * It imports the client composable on purpose: the contract spans both apps.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { legalMoves } from "@ludo/shared";
import type { GameOptions, GameState, ServerMessage } from "@ludo/shared";
import { useGameAnimation } from "../../../client/src/features/match/use-game-animation";
import { createGameSession, handleMove, handleRoll, handleTimeout } from "./game-session.js";
import { initGame } from "./init-game.js";
import { createRoom } from "./room.js";
import { createSeededRng } from "../game/rng/rng.js";

/**
 * The fields a client can see. Server-only: consecutiveSixes, and standings
 * while the game runs — a seat that finishes mid-game is placed on the server
 * but no message says so; the client learns the standings from "finished".
 */
function visible(state: GameState) {
  return {
    status: state.status,
    activeSeat: state.activeSeat,
    diceValue: state.diceValue,
    standings: state.status === "finished" ? [...state.standings] : [],
    seats: state.seats.map((s) => `${s.index}:${s.state}`),
    tokens: Object.fromEntries(state.tokens.map((t) => [t.id, t.cell])),
  };
}

function playMirrored(players: number, options: GameOptions, seed: number): number {
  const rng = createSeededRng(seed);
  const room = createRoom("r1", 8, 0);
  room.options = { ...options };
  for (let i = 1; i <= players; i++) {
    room.members.set(`p${i}`, { playerId: `p${i}`, name: `P${i}`, ready: true, kind: "human" });
  }
  const session = createGameSession(initGame(room, "g1", rng));
  session.rng = rng;

  const client = useGameAnimation();
  client.handleMessage({ type: "state", state: structuredClone(session.state) });

  for (let actions = 0; actions < 20_000; actions++) {
    const state = session.state;
    if (state.status === "finished") return actions;

    let messages: ServerMessage[];
    if (options.timerEnabled && rng.random() < 0.05) messages = handleTimeout(session);
    else if (state.status === "rolling") messages = handleRoll(session);
    else {
      const color = state.seats.find((s) => s.index === state.activeSeat)!.color;
      const moves = legalMoves(
        state.tokens.filter((t) => t.color === color),
        state.diceValue!,
        state.activeSeat,
        state.seats.length,
        state.tokens,
        state.options.wallEnabled,
        state.options.startGuardEnabled,
      );
      messages = handleMove(session, moves[Math.floor(rng.random() * moves.length)]!.tokenId);
    }

    for (const msg of structuredClone(messages)) client.handleMessage(msg);
    vi.runAllTimers();

    const types = messages.map((m) => m.type).join(",");
    expect(visible(client.gameState.value!), `after [${types}]`).toEqual(visible(session.state));
  }
  throw new Error("game did not end");
}

describe("client mirrors the server state from messages alone", () => {
  afterEach(() => vi.useRealTimers());

  const mixes: [number, GameOptions][] = [
    [
      2,
      {
        wallEnabled: false,
        autoMoveEnabled: true,
        timerEnabled: false,
        startGuardEnabled: true,
        consecutiveSixLimitEnabled: false,
      },
    ],
    [
      3,
      {
        wallEnabled: true,
        autoMoveEnabled: false,
        timerEnabled: true,
        startGuardEnabled: false,
        consecutiveSixLimitEnabled: true,
      },
    ],
    [
      4,
      {
        wallEnabled: true,
        autoMoveEnabled: true,
        timerEnabled: true,
        startGuardEnabled: true,
        consecutiveSixLimitEnabled: true,
      },
    ],
    [
      6,
      {
        wallEnabled: false,
        autoMoveEnabled: false,
        timerEnabled: true,
        startGuardEnabled: true,
        consecutiveSixLimitEnabled: false,
      },
    ],
  ];

  for (const [players, options] of mixes) {
    it(`${players} players, ${Object.entries(options)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .join("+")}`, () => {
      vi.useFakeTimers();
      expect(playMirrored(players, options, players * 31)).toBeGreaterThan(0);
    });
  }
});
