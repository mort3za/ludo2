import { describe, it, expect, vi, afterEach } from "vitest";
import { watch } from "vue";
import type { GameState, Token } from "@ludo/shared";
import { TIMINGS, DEFAULT_GAME_OPTIONS } from "@ludo/shared";
import { useGameAnimation } from "./use-game-animation";

const FIRST_STEP_DELAY_MS = 16;
const STEP_INTERVAL_MS = TIMINGS.tokenStep;
const TOKEN_TRANSITION_MS = TIMINGS.tokenStep;
const TURN_PASS_MS = TIMINGS.turnPass;

function makeState(overrides: Partial<GameState> = {}): GameState {
  return {
    gameId: "test-game",
    status: "rolling",
    activeSeat: 1,
    diceValue: null,
    consecutiveSixes: 0,
    standings: [],
    options: { ...DEFAULT_GAME_OPTIONS },
    seats: [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
    ],
    tokens: [
      { id: "b1", color: "blue", cell: "T/5" },
      { id: "r1", color: "red", cell: "T/14" },
    ] as Token[],
    ...overrides,
  };
}

describe("useGameAnimation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes presence messages on to the page", () => {
    const applied = vi.fn();
    const { handleMessage } = useGameAnimation(applied);
    handleMessage({ type: "state", state: makeState() });

    handleMessage({ type: "presence", seat: 2, connected: false });

    expect(applied).toHaveBeenLastCalledWith({ type: "presence", seat: 2, connected: false });
  });

  it("removes a kicked seat's tokens and marks the seat vacant", () => {
    const { gameState, handleMessage } = useGameAnimation();
    handleMessage({ type: "state", state: makeState() });

    handleMessage({ type: "kicked", seat: 2 });

    // Mirrors the server's applyKick: every token of the kicked color is gone.
    expect(gameState.value!.tokens.map((t) => t.id)).toEqual(["b1"]);
    expect(gameState.value!.seats.find((s) => s.index === 2)!.state).toBe("vacant");
  });

  it("bumps rollNonce only on real rolls — a reconnect resync never requests a spin", () => {
    const applied = vi.fn();
    const { lastRolledValue, rollNonce, handleMessage } = useGameAnimation(applied);

    // Initial sync of an idle, not-yet-rolled turn (diceValue: null).
    handleMessage({ type: "state", state: makeState() });
    expect(rollNonce.value).toBe(0);
    expect(lastRolledValue.value).toBeNull();

    // A real roll requests a spin.
    handleMessage({ type: "rolled", seat: 1, value: 3 });
    expect(rollNonce.value).toBe(1);

    // Reconnect resync mid-game (e.g. iOS background → foreground). diceValue is
    // null because the active player hasn't rolled yet — this must NOT spin.
    handleMessage({ type: "state", state: makeState({ diceValue: null }) });
    expect(rollNonce.value).toBe(1);
    expect(lastRolledValue.value).toBeNull();
  });

  it("holds move and turn messages until the roll has been revealed and shown", () => {
    vi.useFakeTimers();
    const applied = vi.fn();
    const { gameState, lastRolledValue, isActionLocked, handleMessage } = useGameAnimation(applied);

    handleMessage({ type: "state", state: makeState() });
    applied.mockClear();

    handleMessage({ type: "rolled", seat: 1, value: 3 });
    handleMessage({
      type: "moved",
      tokenId: "b1",
      to: "T/8",
      path: ["T/6", "T/7", "T/8"],
    });
    handleMessage({ type: "turn", seat: 2, deadline: 12345 });

    expect(lastRolledValue.value).toBeNull();
    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(applied).toHaveBeenCalledTimes(1);
    expect(applied).toHaveBeenLastCalledWith({ type: "rolled", seat: 1, value: 3 });

    vi.advanceTimersByTime(TIMINGS.diceReveal);

    expect(lastRolledValue.value).toBe(3);
    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(applied).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TIMINGS.diceShow - 1);

    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);

    vi.advanceTimersByTime(FIRST_STEP_DELAY_MS);

    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "moved"]);

    vi.advanceTimersByTime(FIRST_STEP_DELAY_MS);

    // The board glides the token; the state keeps its start cell until the last hop.
    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "moved"]);

    vi.advanceTimersByTime(STEP_INTERVAL_MS);

    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/5");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(isActionLocked.value).toBe(true);

    vi.advanceTimersByTime(STEP_INTERVAL_MS + TOKEN_TRANSITION_MS - FIRST_STEP_DELAY_MS);

    expect(gameState.value?.tokens.find((t) => t.id === "b1")?.cell).toBe("T/8");
    expect(gameState.value?.activeSeat).toBe(1);
    expect(isActionLocked.value).toBe(true);

    vi.advanceTimersByTime(1);

    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.activeSeat).toBe(2);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "moved", "turn"]);

    vi.advanceTimersByTime(TURN_PASS_MS - 1);

    expect(isActionLocked.value).toBe(true);

    vi.advanceTimersByTime(1);

    expect(isActionLocked.value).toBe(false);
  });

  it("holds finished until the roll result has been shown", () => {
    vi.useFakeTimers();
    const applied = vi.fn();
    const { gameState, isActionLocked, handleMessage } = useGameAnimation(applied);

    handleMessage({ type: "state", state: makeState() });
    applied.mockClear();

    handleMessage({ type: "rolled", seat: 1, value: 6 });
    handleMessage({ type: "finished", standings: [1, 2] });

    expect(gameState.value?.status).toBe("moving");
    expect(isActionLocked.value).toBe(true);
    expect(applied).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TIMINGS.diceReveal + TIMINGS.diceShow);

    expect(isActionLocked.value).toBe(false);
    expect(gameState.value?.status).toBe("finished");
    expect(gameState.value?.standings).toEqual([1, 2]);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "finished"]);
  });

  it("queues the next turn roll until the previous turn handoff and move animation finish", () => {
    vi.useFakeTimers();
    const applied = vi.fn();
    const { gameState, lastRolledValue, isActionLocked, handleMessage } = useGameAnimation(applied);

    handleMessage({ type: "state", state: makeState() });
    applied.mockClear();

    handleMessage({ type: "rolled", seat: 1, value: 6 });
    handleMessage({
      type: "moved",
      tokenId: "b1",
      to: "T/11",
      path: ["T/6", "T/7", "T/8", "T/9", "T/10", "T/11"],
    });
    handleMessage({ type: "turn", seat: 2, deadline: 12345 });
    handleMessage({ type: "rolled", seat: 2, value: 4 });

    vi.advanceTimersByTime(TIMINGS.diceReveal + TIMINGS.diceShow);

    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.activeSeat).toBe(1);
    expect(gameState.value?.diceValue).toBe(6);
    expect(lastRolledValue.value).toBe(6);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "moved"]);

    vi.advanceTimersByTime(FIRST_STEP_DELAY_MS + 5 * STEP_INTERVAL_MS + TOKEN_TRANSITION_MS);

    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.activeSeat).toBe(2);
    expect(gameState.value?.diceValue).toBeNull();
    expect(lastRolledValue.value).toBe(6);
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["rolled", "moved", "turn"]);

    vi.advanceTimersByTime(TURN_PASS_MS);

    expect(isActionLocked.value).toBe(true);
    expect(gameState.value?.diceValue).toBe(4);
    expect(lastRolledValue.value).toBeNull();
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual([
      "rolled",
      "moved",
      "turn",
      "rolled",
    ]);

    vi.advanceTimersByTime(TIMINGS.diceReveal);

    expect(lastRolledValue.value).toBe(4);
  });

  it("keeps the moved token on top while a captured token animates back to yard", () => {
    vi.useFakeTimers();
    const applied = vi.fn();
    const { gameState, animating, stackingTokenId, handleMessage } = useGameAnimation(applied);

    handleMessage({
      type: "state",
      state: makeState({
        status: "moving",
        diceValue: 3,
        tokens: [
          { id: "b1", color: "blue", cell: "T/5" },
          { id: "r1", color: "red", cell: "T/8" },
        ],
      }),
    });
    applied.mockClear();

    handleMessage({
      type: "moved",
      tokenId: "b1",
      to: "T/8",
      path: ["T/6", "T/7", "T/8"],
    });
    handleMessage({ type: "captured", tokenId: "r1", to: "Y/2/0" });

    expect(stackingTokenId.value).toBe("b1");

    vi.advanceTimersByTime(FIRST_STEP_DELAY_MS + 2 * STEP_INTERVAL_MS + TOKEN_TRANSITION_MS);

    expect(gameState.value?.tokens.find((token) => token.id === "r1")?.cell).toBe("Y/2/0");
    expect(animating.value?.tokenId).toBe("r1");
    expect(stackingTokenId.value).toBe("b1");

    vi.advanceTimersByTime(TOKEN_TRANSITION_MS - 1);

    expect(stackingTokenId.value).toBe("b1");
    expect(animating.value?.tokenId).toBe("r1");

    vi.advanceTimersByTime(FIRST_STEP_DELAY_MS);

    expect(animating.value).toBeNull();
    expect(stackingTokenId.value).toBeNull();
    expect(applied.mock.calls.map(([msg]) => msg.type)).toEqual(["moved", "captured"]);
  });

  it("changes the moving token's cell once, at the last hop, and calls onStep on every hop", () => {
    vi.useFakeTimers();
    const onStep = vi.fn();
    const { gameState, handleMessage } = useGameAnimation(undefined, onStep);

    handleMessage({
      type: "state",
      state: makeState({
        status: "moving",
        diceValue: 3,
      }),
    });

    handleMessage({
      type: "moved",
      tokenId: "b1",
      to: "T/8",
      path: ["T/6", "T/7", "T/8"],
    });

    const cells: string[] = [];
    watch(
      () => gameState.value?.tokens.find((token) => token.id === "b1")?.cell,
      (cell) => cells.push(cell!),
      { flush: "sync" },
    );
    const lastHop = FIRST_STEP_DELAY_MS + 2 * STEP_INTERVAL_MS;

    vi.advanceTimersByTime(lastHop - 1);
    expect(gameState.value?.tokens.find((token) => token.id === "b1")?.cell).toBe("T/5");
    expect(onStep).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(1);
    expect(gameState.value?.tokens.find((token) => token.id === "b1")?.cell).toBe("T/8");
    expect(onStep).toHaveBeenCalledTimes(3);

    vi.runAllTimers();
    // One state change per move: the board does not rebuild its scene per hop.
    expect(cells).toEqual(["T/8"]);
  });

  it("starts the glide on the hop timers' clock: when the moved message arrives, plus the first-hop delay", () => {
    vi.useFakeTimers();
    const now = vi.spyOn(performance, "now").mockReturnValue(5000);
    const { movingPath, handleMessage } = useGameAnimation();
    handleMessage({ type: "state", state: makeState({ status: "moving", diceValue: 3 }) });

    handleMessage({ type: "moved", tokenId: "b1", to: "T/8", path: ["T/6", "T/7", "T/8"] });

    expect(movingPath.value).toMatchObject({
      tokenId: "b1",
      from: "T/5",
      path: ["T/6", "T/7", "T/8"],
      startAt: 5000 + FIRST_STEP_DELAY_MS,
    });
    now.mockRestore();
  });

  it("stores the standings from a placed message, after the move it follows", () => {
    vi.useFakeTimers();
    const { gameState, handleMessage } = useGameAnimation();
    handleMessage({ type: "state", state: makeState({ status: "moving", diceValue: 1 }) });

    handleMessage({ type: "moved", tokenId: "b1", to: "T/6", path: ["T/6"] });
    handleMessage({ type: "placed", standings: [1] });
    // Queued behind the move animation, like every game event.
    expect(gameState.value?.standings).toEqual([]);

    vi.runAllTimers();
    expect(gameState.value?.standings).toEqual([1]);
  });
});
