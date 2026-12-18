import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRouter, type WsClient, type RoomStore } from "./router.js";
import type { ServerMessage } from "@ludo/shared";
import {
  addBotMember,
  admitPlayer,
  createRoom,
  joinRoom,
  setReady,
  type Room,
} from "../rooms/room.js";
import { initGame } from "../rooms/init-game.js";
import { createGameSession } from "../rooms/game-session.js";

function makeMockClient(playerId: string): WsClient {
  return {
    playerId,
    roomId: "room-1",
    send: vi.fn(),
  };
}

function makeLobbyRoom(players: string[]): Room {
  let room = createRoom("room-1", 4, 1000);
  for (const pid of players) {
    room = (joinRoom(room, pid) as { ok: true; room: Room }).room;
  }
  return room;
}

describe("WS router", () => {
  let rooms: RoomStore;

  beforeEach(() => {
    rooms = new Map();
  });

  describe("dispatch", () => {
    it("dispatches ready message to room", () => {
      let room = makeLobbyRoom(["p1", "p2"]);
      // Ensure p1 starts unready so the toggle sets it to true
      room = (setReady(room, "p1", false) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const client = makeMockClient("p1");
      const router = createRouter(rooms);

      router.dispatch(client, { type: "ready" });

      const updated = rooms.get("room-1")!;
      expect(updated.members.get("p1")?.ready).toBe(true);
    });

    it("sends error for unknown room", () => {
      const client = makeMockClient("p1");
      client.roomId = "nonexistent";
      const router = createRouter(rooms);

      router.dispatch(client, { type: "ready" });

      expect(client.send).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error", message: "room-not-found" }),
      );
    });

    it("sends error for player not in room", () => {
      const room = makeLobbyRoom(["p1"]);
      rooms.set("room-1", room);
      const client = makeMockClient("ghost");
      const router = createRouter(rooms);

      router.dispatch(client, { type: "ready" });

      expect(client.send).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
    });
  });

  describe("broadcast", () => {
    it("broadcasts to all clients in a room", () => {
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);

      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);

      const msg: ServerMessage = { type: "error", message: "test" };
      router.broadcast("room-1", msg);

      expect(c1.send).toHaveBeenCalledWith(msg);
      expect(c2.send).toHaveBeenCalledWith(msg);
    });

    it("does not broadcast to clients in other rooms", () => {
      const room = makeLobbyRoom(["p1"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);

      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      c2.roomId = "other-room";
      router.addClient(c1);
      router.addClient(c2);

      const msg: ServerMessage = { type: "error", message: "test" };
      router.broadcast("room-1", msg);

      expect(c1.send).toHaveBeenCalledWith(msg);
      expect(c2.send).not.toHaveBeenCalled();
    });

    it("removeClient stops receiving broadcasts", () => {
      const room = makeLobbyRoom(["p1"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);

      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.removeClient(c1);

      const msg: ServerMessage = { type: "error", message: "test" };
      router.broadcast("room-1", msg);

      expect(c1.send).not.toHaveBeenCalled();
    });
  });

  describe("lobby disconnect retains members", () => {
    it("keeps a disconnected member in the room and never transfers ownership", () => {
      const room = makeLobbyRoom(["p1", "p2"]); // p1 is owner
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);

      router.handleClose(c1); // owner disconnects

      const after = rooms.get("room-1")!;
      expect(after.members.has("p1")).toBe(true); // retained, not removed
      expect(after.ownerId).toBe("p1"); // ownership never moves
      expect(router.hasConnectedPlayers("room-1")).toBe(true); // p2 still here
    });

    it("broadcasts the disconnected member as not-connected", () => {
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);

      router.handleClose(c1);

      const lobbyMsg = (c2.send as ReturnType<typeof vi.fn>).mock.calls
        .map((call) => call[0] as ServerMessage)
        .reverse()
        .find((m): m is Extract<ServerMessage, { type: "lobby" }> => m.type === "lobby");
      expect(lobbyMsg).toBeDefined();
      const p1Entry = lobbyMsg!.players.find((p) => p.playerId === "p1");
      expect(p1Entry?.connected).toBe(false);
      expect(lobbyMsg!.ownerId).toBe("p1");
    });

    it("reports no connected players once everyone has disconnected", () => {
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);

      router.handleClose(c1);
      router.handleClose(c2);

      expect(router.hasConnectedPlayers("room-1")).toBe(false);
      // Room and its members survive in memory until the expiry sweep reclaims it.
      expect(rooms.get("room-1")!.members.size).toBe(2);
    });
  });

  describe("player with two sockets", () => {
    it("stays connected while another socket of the same player is open", () => {
      const room = makeLobbyRoom(["p1"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const oldSocket = makeMockClient("p1");
      const newSocket = makeMockClient("p1");
      router.addClient(oldSocket);
      // Reconnect: the new socket opens before the server sees the old one close.
      router.addClient(newSocket);

      router.handleClose(oldSocket);

      expect(router.hasConnectedPlayers("room-1")).toBe(true);
    });

    it("does not announce a seat as away when the player still has a live socket", () => {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const oldSocket = makeMockClient("p1");
      const newSocket = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(oldSocket);
      router.addClient(c2);
      router.dispatch(oldSocket, { type: "start" });
      router.addClient(newSocket);

      router.handleClose(oldSocket);

      const sent = (c2.send as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
      expect(sent.some((m) => m.type === "presence" && m.connected === false)).toBe(false);
    });
  });

  describe("getGameSession", () => {
    it("returns undefined when no game is active", () => {
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      expect(router.getGameSession("room-1")).toBeUndefined();
    });

    it("returns the game session after start", () => {
      // Create a room with 4 players all ready
      let room = makeLobbyRoom(["p1", "p2", "p3", "p4"]);
      for (const pid of ["p1", "p2", "p3", "p4"]) {
        room = (setReady(room, pid, true) as { ok: true; room: Room }).room;
      }
      rooms.set("room-1", room);

      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);

      router.dispatch(c1, { type: "start" });

      const session = router.getGameSession("room-1");
      expect(session).toBeDefined();
      expect(session!.state.status).toBe("rolling");
    });
  });

  describe("resync", () => {
    function setupRunningGame() {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      (c1.send as ReturnType<typeof vi.fn>).mockClear();
      return { router, c1, session };
    }

    it("re-sends authoritative state to the requesting client", () => {
      const { router, c1 } = setupRunningGame();
      router.dispatch(c1, { type: "resync" });
      expect(c1.send).toHaveBeenCalledWith(expect.objectContaining({ type: "state" }));
    });

    it("includes a turn message while awaiting a roll", () => {
      const { router, c1, session } = setupRunningGame();
      session.state.status = "rolling";
      router.dispatch(c1, { type: "resync" });
      expect(c1.send).toHaveBeenCalledWith(expect.objectContaining({ type: "turn" }));
    });

    it("omits the turn message mid-move so the client stays in moving", () => {
      const { router, c1, session } = setupRunningGame();
      session.state.status = "moving";
      session.state.diceValue = 3;
      router.dispatch(c1, { type: "resync" });
      const calls = (c1.send as ReturnType<typeof vi.fn>).mock.calls;
      expect(calls.some((call) => call[0]?.type === "state")).toBe(true);
      expect(calls.some((call) => call[0]?.type === "turn")).toBe(false);
    });

    it("sends the final state and the result when the game has finished", () => {
      // A client that missed the "finished" broadcast (dropped socket, locked
      // phone) must still learn the game is over, or it stays on a dead board.
      const { router, c1, session } = setupRunningGame();
      session.state.status = "finished";
      session.state.standings = [1, 3];
      router.dispatch(c1, { type: "resync" });
      const sent = (c1.send as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
      expect(sent.map((m) => m.type)).toEqual(["state", "finished"]);
      expect(sent[1]).toEqual({ type: "finished", standings: [1, 3] });
    });
  });

  // MOR-203: reconnect/resync must not mutate game state or reset the clock.
  describe("resync preserves state", () => {
    function setupTimedGame() {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      room.options = { ...room.options, timerEnabled: true };
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      return { router, c1, session };
    }

    function sentMessages(c: WsClient): ServerMessage[] {
      return (c.send as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0]);
    }

    it("replays the live turn deadline instead of recomputing a fresh one", () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date("2026-06-21T00:00:00Z"));
        const { router, c1, session } = setupTimedGame();
        const originalDeadline = session.turnDeadline;
        expect(originalDeadline).toBeGreaterThan(0);
        (c1.send as ReturnType<typeof vi.fn>).mockClear();

        // Player is disconnected for a while, then resyncs. The deadline must
        // be the turn's original deadline, not Date.now() + turnTimeout.
        vi.advanceTimersByTime(10_000);
        router.dispatch(c1, { type: "resync" });

        const turnMsg = sentMessages(c1).find((m) => m.type === "turn");
        expect(turnMsg).toMatchObject({ type: "turn", deadline: originalDeadline });
      } finally {
        vi.useRealTimers();
      }
    });

    it("carries the live deadline in the state message mid-move", () => {
      // Mid-move no turn message is sent, so the state message is the only
      // way a rejoining client learns how long the turn still runs.
      const { router, c1, session } = setupTimedGame();
      session.state.status = "moving";
      session.state.diceValue = 3;
      (c1.send as ReturnType<typeof vi.fn>).mockClear();

      router.dispatch(c1, { type: "resync" });

      const stateMsg = sentMessages(c1).find((m) => m.type === "state");
      expect(stateMsg).toMatchObject({ type: "state", deadline: session.turnDeadline });
      expect(session.turnDeadline).toBeGreaterThan(0);
    });

    it("re-sends an unchanged authoritative state across all fields", () => {
      const { router, c1, session } = setupTimedGame();
      // Put the session in a representative mid-game state.
      session.state.diceValue = 4;
      session.state.consecutiveSixes = 1;
      const before = structuredClone(session.state);
      (c1.send as ReturnType<typeof vi.fn>).mockClear();

      router.dispatch(c1, { type: "resync" });

      const stateMsg = sentMessages(c1).find((m) => m.type === "state");
      // Turn / active player, dice + phase, tokens, standings, sixes — all intact.
      expect(stateMsg).toMatchObject({ type: "state", state: before });
    });
  });

  describe("who may act (gameplay §5, §7)", () => {
    function runningGame() {
      let room = makeLobbyRoom(["p1", "p2", "p3"]);
      for (const pid of ["p1", "p2", "p3"]) {
        room = (setReady(room, pid, true) as { ok: true; room: Room }).room;
      }
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      // A late visitor joins as a spectator (what the socket open handler does).
      const watched = admitPlayer(rooms.get("room-1")!, "late");
      if (watched.ok) rooms.set("room-1", watched.room);
      return { router, session };
    }
    const lastSent = (client: WsClient) =>
      (client.send as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];

    it("refuses a roll from a seated player whose turn it is not", () => {
      const { router, session } = runningGame();
      const other = session.state.seats.find(
        (s) => s.state === "active" && s.index !== session.state.activeSeat,
      )!;
      const client = makeMockClient(other.playerId!);
      router.addClient(client);

      router.dispatch(client, { type: "roll" });

      expect(lastSent(client)).toEqual({ type: "error", message: "not-your-turn" });
      expect(session.state.diceValue).toBeNull();
    });

    it("refuses any game action from a spectator", () => {
      const { router, session } = runningGame();
      const spectator = makeMockClient("late");
      router.addClient(spectator);

      router.dispatch(spectator, { type: "roll" });
      expect(lastSent(spectator)).toEqual({ type: "error", message: "not-in-room" });
      router.dispatch(spectator, { type: "move", tokenId: "1-1" });
      expect(lastSent(spectator)).toEqual({ type: "error", message: "not-in-room" });
      expect(session.state.diceValue).toBeNull();
    });

    it("lets a spectator ask for a fresh snapshot (resync: any time)", () => {
      const { router } = runningGame();
      const spectator = makeMockClient("late");
      router.addClient(spectator);

      router.dispatch(spectator, { type: "resync" });

      expect(spectator.send).toHaveBeenCalledWith(expect.objectContaining({ type: "state" }));
    });

    it("refuses owner-only lobby actions from other members", () => {
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c2 = makeMockClient("p2");
      router.addClient(c2);

      for (const message of [
        { type: "add_bot" },
        { type: "remove_player", playerId: "p1" },
        { type: "start" },
      ] as const) {
        router.dispatch(c2, message);
        expect(lastSent(c2)).toEqual({
          type: "error",
          message: message.type === "start" ? "cannot-start" : "not-owner",
        });
      }
      expect(rooms.get("room-1")!.members.size).toBe(2);
    });

    it("refuses debug messages in production", () => {
      vi.stubEnv("NODE_ENV", "production");
      try {
        const { router, session } = runningGame();
        const active = session.state.seats.find((s) => s.index === session.state.activeSeat)!;
        const client = makeMockClient(active.playerId!);
        router.addClient(client);

        router.dispatch(client, { type: "debug_set_dice", seat: active.index, value: 6 });
        expect(lastSent(client)).toEqual({ type: "error", message: "debug-disabled" });
        router.dispatch(client, { type: "debug_undo" });
        expect(lastSent(client)).toEqual({ type: "error", message: "debug-disabled" });
        expect(session.forcedRolls.size).toBe(0);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe("rematch", () => {
    function setupFinishedGame() {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      session.state.status = "finished";
      (c1.send as ReturnType<typeof vi.fn>).mockClear();
      (c2.send as ReturnType<typeof vi.fn>).mockClear();
      return { router, c1, c2, session };
    }

    it("returns error when sender is not owner", () => {
      const { router, c2 } = setupFinishedGame();
      router.dispatch(c2, { type: "rematch" });
      expect(c2.send).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error", message: "not-owner" }),
      );
    });

    it("returns error when game is not finished", () => {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });
      (c1.send as ReturnType<typeof vi.fn>).mockClear();

      router.dispatch(c1, { type: "rematch" });

      expect(c1.send).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
    });

    it("broadcasts new state with same playerIds and empty standings", () => {
      const { router, c1, c2, session } = setupFinishedGame();
      const origPlayerIds = new Set(
        session.state.seats.filter((s) => s.playerId !== null).map((s) => s.playerId),
      );

      router.dispatch(c1, { type: "rematch" });

      const stateCall = (c1.send as ReturnType<typeof vi.fn>).mock.calls.find(
        (call) => call[0]?.type === "state",
      );
      expect(stateCall).toBeDefined();
      const newState = stateCall![0].state;
      expect(newState.standings).toEqual([]);
      const newPlayerIds = new Set(
        newState.seats
          .filter((s: { playerId: string | null }) => s.playerId !== null)
          .map((s: { playerId: string }) => s.playerId),
      );
      expect(newPlayerIds).toEqual(origPlayerIds);
      expect(c2.send).toHaveBeenCalledWith(expect.objectContaining({ type: "state" }));
    });

    it("broadcasts a new turn message after rematch", () => {
      const { router, c1 } = setupFinishedGame();
      router.dispatch(c1, { type: "rematch" });
      expect(c1.send).toHaveBeenCalledWith(expect.objectContaining({ type: "turn" }));
    });
  });

  // Server-restart resilience: in-progress games are persisted and restored.
  describe("back to lobby", () => {
    function finishedGame() {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      const c2 = makeMockClient("p2");
      router.addClient(c1);
      router.addClient(c2);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      // Finish the game the same way the persistence tests do.
      session.state.activeSeat = session.state.seats.find((s) => s.playerId === "p1")!.index;
      session.state.status = "finished";
      router.dispatch(c1, { type: "roll" });
      expect(rooms.get("room-1")!.phase).toBe("post-game");
      return { router, c1, c2 };
    }

    it("returns a finished room to a working lobby for everyone", () => {
      const { router, c1, c2 } = finishedGame();
      (c1.send as ReturnType<typeof vi.fn>).mockClear();

      router.dispatch(c2, { type: "back_to_lobby" });

      expect(rooms.get("room-1")!.phase).toBe("lobby");
      expect(router.getGameSession("room-1")).toBeUndefined();
      const sent = (c1.send as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
      expect(sent.some((m) => m.type === "lobby")).toBe(true);

      // The lobby really works: everyone readies and the owner starts a new game.
      router.dispatch(c1, { type: "ready" });
      router.dispatch(c2, { type: "ready" });
      router.dispatch(c1, { type: "start" });
      expect(rooms.get("room-1")!.phase).toBe("playing");
      expect(router.getGameSession("room-1")!.state.status).toBe("rolling");
    });

    it("is refused while the game is still running", () => {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });

      router.dispatch(c1, { type: "back_to_lobby" });

      expect(rooms.get("room-1")!.phase).toBe("playing");
      expect(c1.send).toHaveBeenCalledWith({ type: "error", message: "not-in-post-game" });
    });
  });

  describe("game persistence", () => {
    function setupWithDeps() {
      let room = makeLobbyRoom(["p1", "p2"]);
      room = (setReady(room, "p1", true) as { ok: true; room: Room }).room;
      room = (setReady(room, "p2", true) as { ok: true; room: Room }).room;
      rooms.set("room-1", room);
      const persistGame = vi.fn();
      const completeGame = vi.fn();
      const router = createRouter(rooms, { persistGame, completeGame });
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      return { router, c1, persistGame, completeGame };
    }

    it("persists the game when it starts", () => {
      const { router, c1, persistGame } = setupWithDeps();
      router.dispatch(c1, { type: "start" });
      const gameId = router.getGameSession("room-1")!.state.gameId;
      expect(persistGame).toHaveBeenCalledWith("room-1", gameId, expect.any(String));
    });

    it("flags the persisted game completed and enters post-game once it finishes", () => {
      const { router, c1, completeGame } = setupWithDeps();
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      const gameId = session.state.gameId;
      // Force a finished game; a state-changing dispatch by the active player
      // routes through scheduleOrClear, which triggers cleanup.
      session.state.activeSeat = session.state.seats.find((s) => s.playerId === "p1")!.index;
      session.state.status = "finished";
      router.dispatch(c1, { type: "roll" });
      expect(completeGame).toHaveBeenCalledWith(gameId);
      // The room is kept alive in its post-game window, not destroyed, so the
      // result stays viewable and the same link can host a rematch.
      const room = rooms.get("room-1")!;
      expect(room.phase).toBe("post-game");
      expect(room.gameEndedAt).not.toBeNull();
    });

    it("persists the final (finished) snapshot so the result survives a restart", () => {
      const { router, c1, persistGame } = setupWithDeps();
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      const gameId = session.state.gameId;
      persistGame.mockClear();
      session.state.activeSeat = session.state.seats.find((s) => s.playerId === "p1")!.index;
      session.state.status = "finished";
      session.state.standings = [session.state.activeSeat];
      router.dispatch(c1, { type: "roll" });

      // The last snapshot written carries the finished state (with standings),
      // not the pre-final-move state, so it can be served for the post-game window.
      expect(persistGame).toHaveBeenCalledWith("room-1", gameId, expect.any(String));
      const lastCall = persistGame.mock.calls.at(-1)!;
      const snapshot = JSON.parse(lastCall[2] as string) as { state: { status: string } };
      expect(snapshot.state.status).toBe("finished");
    });

    it("restoreSession re-registers a game so it can be played", () => {
      const mockRng = { random: () => 0.5, rollDie: () => 3 };
      const room = makeLobbyRoom(["p1", "p2"]);
      rooms.set("room-1", room);
      const session = createGameSession(initGame(room, "game-1", mockRng));
      const router = createRouter(rooms);
      router.restoreSession("room-1", session);
      expect(router.getGameSession("room-1")).toBe(session);
    });
  });

  describe("turn timer (production)", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "production");
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    });

    /** Start a timed game where human p1 plays against a bot or human p2. */
    function startTimedGame(opponent: "bot" | "human") {
      let room = makeLobbyRoom(opponent === "bot" ? ["p1"] : ["p1", "p2"]);
      if (opponent === "bot") {
        room = (addBotMember(room, () => "aggressor") as { ok: true; room: Room }).room;
      }
      for (const m of room.members.values()) {
        if (m.kind === "human") {
          room = (setReady(room, m.playerId, true) as { ok: true; room: Room }).room;
        }
      }
      room = { ...room, options: { ...room.options, timerEnabled: true } };
      rooms.set("room-1", room);
      const router = createRouter(rooms);
      const c1 = makeMockClient("p1");
      router.addClient(c1);
      router.dispatch(c1, { type: "start" });
      const session = router.getGameSession("room-1")!;
      const humanSeat = session.state.seats.find((s) => s.playerId === "p1")!.index;
      expect(session.state.activeSeat).toBe(humanSeat);
      return { router, c1, session, humanSeat };
    }

    it("gives the human the full shown clock after a bot turn", () => {
      const { router, c1, session, humanSeat } = startTimedGame("bot");
      const botSeat = session.state.seats.find((s) => s.isBot)!.index;
      // No roll has a legal move (all tokens in the yard): human → bot → human.
      session.forcedRolls.set(humanSeat, 3);
      session.forcedRolls.set(botSeat, 2);
      router.dispatch(c1, { type: "roll" });
      expect(session.state.activeSeat).toBe(botSeat);

      // Let the bot play its turn; the turn comes back to the human.
      vi.advanceTimersByTime(5_000);
      expect(session.state.activeSeat).toBe(humanSeat);

      // Just before the deadline the human shows: no timeout yet.
      vi.advanceTimersByTime(session.turnDeadline - Date.now() - 1);
      expect(session.state.activeSeat).toBe(humanSeat);
      expect(session.seatMisses.get(humanSeat) ?? 0).toBe(0);

      // Once the deadline passes, the turn times out.
      vi.advanceTimersByTime(2);
      expect(session.seatMisses.get(humanSeat)).toBe(1);
    });

    it("lets the bot play after a human's turn times out", () => {
      const { session, humanSeat } = startTimedGame("bot");
      const botSeat = session.state.seats.find((s) => s.isBot)!.index;
      // The bot's roll has no legal move (all tokens in the yard), so its turn
      // passes straight back to the human.
      session.forcedRolls.set(botSeat, 2);

      vi.advanceTimersByTime(session.turnDeadline - Date.now() + 1);
      expect(session.seatMisses.get(humanSeat)).toBe(1);
      expect(session.state.activeSeat).toBe(botSeat);

      vi.advanceTimersByTime(5_000);
      expect(session.state.activeSeat).toBe(humanSeat);
    });

    it("keeps one deadline for the whole turn: rolling does not restart it", () => {
      const { router, c1, session, humanSeat } = startTimedGame("human");
      const color = session.state.seats.find((s) => s.index === humanSeat)!.color;
      // Two track tokens → a roll of 3 leaves a choice, so the turn waits in "moving".
      session.state.tokens = session.state.tokens.map((t, i) =>
        t.color === color && i % 4 === 0 ? { ...t, cell: "T/5" } : t,
      );
      session.state.tokens = session.state.tokens.map((t, i) =>
        t.color === color && i % 4 === 1 ? { ...t, cell: "T/8" } : t,
      );
      session.forcedRolls.set(humanSeat, 3);
      const deadline = session.turnDeadline;

      vi.advanceTimersByTime(20_000);
      router.dispatch(c1, { type: "roll" });
      expect(session.state.status).toBe("moving");

      // The deadline shown to clients did not change, so the server must
      // expire the turn at that same moment — not 30s after the roll.
      vi.advanceTimersByTime(deadline - Date.now() + 1);
      expect(session.seatMisses.get(humanSeat)).toBe(1);
    });
  });
});
