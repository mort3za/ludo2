import type { ClientMessage, ServerMessage, GameOptions } from "@ludo/shared";
import { logger } from "../lib/logger.js";
import {
  setReady,
  setOptions,
  canStart,
  startGame,
  addBotMember,
  removeMember,
  returnToLobby,
  renameMember,
  endGame,
  type Room,
} from "../rooms/room.js";
import { initGame } from "../rooms/init-game.js";
import { createCryptoRng } from "../game/rng/rng.js";
import {
  createGameSession,
  handleRoll,
  handleMove,
  handleTimeout,
  startTurnDeadline,
  type GameSession,
} from "../rooms/game-session.js";
import { serializeGame } from "../rooms/game-persistence.js";
import { scheduleBotTurn } from "../game/ai/driver.js";
import {
  handleDebugSetState,
  handleDebugUndo,
  handleDebugSetDice,
  type DebugContext,
} from "./debug-handlers.js";

export interface WsClient {
  playerId: string;
  roomId: string;
  send: (msg: ServerMessage) => void;
}

export type RoomStore = Map<string, Room>;

export interface RouterDeps {
  /** Persist a room's options so they survive across server restarts. */
  persistOptions?: (roomId: string, options: GameOptions) => void;
  /** Persist an in-progress game's full state so it survives a server restart. */
  persistGame?: (roomId: string, gameId: string, snapshot: string) => void;
  /**
   * Flag a finished game as completed so it is not restored as in-progress on a
   * restart inside the post-game window. The row itself is reclaimed later — by
   * the idle sweep once the window elapses, or by the retention purge.
   */
  completeGame?: (gameId: string) => void;
}

export interface Router {
  dispatch: (client: WsClient, message: ClientMessage) => void;
  broadcast: (roomId: string, msg: ServerMessage) => void;
  broadcastLobby: (roomId: string, room: Room) => void;
  addClient: (client: WsClient) => void;
  removeClient: (client: WsClient) => void;
  handleClose: (client: WsClient) => void;
  /** Whether any client is currently connected to the room. */
  hasConnectedPlayers: (roomId: string) => boolean;
  /** Drop a removed room's internal bookkeeping (connection/session tracking). */
  forgetRoom: (roomId: string) => void;
  getGameSession: (roomId: string) => GameSession | undefined;
  /** Send a (re)connecting client the game state (and turn/result) it needs. */
  sendGameSnapshot: (client: WsClient) => GameSession | undefined;
  /** Re-register a game restored from persistence and resume its timers/bots. */
  restoreSession: (roomId: string, session: GameSession) => void;
}

export function createRouter(rooms: RoomStore, deps: RouterDeps = {}): Router {
  const clients = new Set<WsClient>();
  const gameSessions = new Map<string, GameSession>();
  const turnTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Track connected players per room: roomId -> Set of playerId
  const connectedPlayers = new Map<string, Set<string>>();

  const isProduction = process.env["NODE_ENV"] === "production";

  /**
   * Arm the server timer to fire at the turn deadline the clients were shown
   * (`session.turnDeadline`), so both clocks always agree. Bot turns are not
   * timed — the bot driver re-arms the timer once the turn reaches a human.
   */
  function scheduleTurnTimeout(roomId: string) {
    if (!isProduction) return;
    clearTurnTimeout(roomId);
    const current = gameSessions.get(roomId);
    if (!current || !current.state.options.timerEnabled || current.turnDeadline === 0) return;
    const active = current.state.seats.find((s) => s.index === current.state.activeSeat);
    if (active?.isBot) return;
    turnTimers.set(
      roomId,
      setTimeout(
        () => {
          const session = gameSessions.get(roomId);
          if (!session || (session.state.status as string) === "finished") return;
          const msgs = handleTimeout(session);
          for (const msg of msgs) broadcast(roomId, msg);
          // A new turn was emitted: arm its timer, or drive the bot that now has it.
          scheduleOrClear(roomId, session);
        },
        Math.max(0, current.turnDeadline - Date.now()),
      ),
    );
  }

  function clearTurnTimeout(roomId: string) {
    const existing = turnTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      turnTimers.delete(roomId);
    }
  }

  function scheduleBotIfNeeded(roomId: string, session: GameSession): void {
    scheduleBotTurn(session, (msgs) => {
      for (const msg of msgs) broadcast(roomId, msg);
      // The turn may have passed to a human: start their clock.
      if (session.state.status !== "finished") scheduleTurnTimeout(roomId);
      else clearTurnTimeout(roomId);
      // Bot turns mutate state directly — persist so a restart doesn't replay them.
      persistOrCleanup(roomId, session);
    });
  }

  /** Init a fresh game, register the session, and broadcast the opening state/turn. */
  function startGameSession(roomId: string, room: Room, gameId: string): void {
    const rng = createCryptoRng();
    const state = initGame(room, gameId, rng);
    const session = createGameSession(state);
    gameSessions.set(roomId, session);
    broadcast(roomId, { type: "state", state });
    broadcast(roomId, {
      type: "turn",
      seat: state.activeSeat,
      deadline: startTurnDeadline(session),
    });
    scheduleTurnTimeout(roomId);
    scheduleBotIfNeeded(roomId, session);
    persistOrCleanup(roomId, session);
  }

  /** Re-register a game restored from persistence and resume its timers/bots. */
  function restoreSession(roomId: string, session: GameSession): void {
    gameSessions.set(roomId, session);
    scheduleTurnTimeout(roomId);
    scheduleBotIfNeeded(roomId, session);
  }

  /** Write the live game state to storage, or wind it down once the game ends. */
  function persistOrCleanup(roomId: string, session: GameSession): void {
    const room = rooms.get(roomId);
    if (session.state.status === "finished") {
      // Move the room into its post-game window (once) so the result stays
      // viewable and the same link can host a rematch; the idle sweep reclaims
      // it — and deletes the persisted game — after the window elapses.
      if (room && room.phase === "playing") {
        rooms.set(roomId, endGame(room, Date.now()));
      }
      // Snapshot the *final* state (standings/winner) before flagging the game
      // completed, so the result can be served for the whole post-game window
      // even after a server restart — not just from the ephemeral in-memory
      // session. Ordering matters: the snapshot upsert marks the row "playing",
      // then completeGame flips it to "completed".
      const finishedRoom = rooms.get(roomId);
      if (finishedRoom) {
        deps.persistGame?.(roomId, session.state.gameId, serializeGame(finishedRoom, session));
      }
      deps.completeGame?.(session.state.gameId);
      return;
    }
    if (room) {
      deps.persistGame?.(roomId, session.state.gameId, serializeGame(room, session));
    }
  }

  /** After a roll/move: keep the clock running unless the game just ended. */
  function scheduleOrClear(roomId: string, session: GameSession): void {
    if (session.state.status !== "finished") {
      scheduleTurnTimeout(roomId);
      scheduleBotIfNeeded(roomId, session);
    } else {
      clearTurnTimeout(roomId);
    }
    persistOrCleanup(roomId, session);
  }

  /** Guard a roll/move: the sender must be a seated player whose turn it is. */
  function requireActivePlayer(client: WsClient, session: GameSession): boolean {
    if (rooms.get(client.roomId)?.spectators.has(client.playerId)) {
      client.send({ type: "error", message: "not-a-player" });
      return false;
    }
    const seat = session.state.seats.find((s) => s.playerId === client.playerId);
    if (!seat || seat.index !== session.state.activeSeat) {
      client.send({ type: "error", message: "not-your-turn" });
      return false;
    }
    return true;
  }

  /** Guard an owner-only lobby action. */
  function requireLobbyOwner(client: WsClient, room: Room): boolean {
    if (room.phase !== "lobby") {
      client.send({ type: "error", message: "not-in-lobby" });
      return false;
    }
    if (room.ownerId !== client.playerId) {
      client.send({ type: "error", message: "not-owner" });
      return false;
    }
    return true;
  }

  const debugCtx: DebugContext = {
    isProduction,
    gameSessions,
    broadcast,
    clearTurnTimeout,
    scheduleTurnTimeout,
    scheduleBotIfNeeded,
  };

  function broadcastLobby(roomId: string, room: Room): void {
    const connected = connectedPlayers.get(roomId) ?? new Set();
    const players = [...room.members.values()].map((m) => ({
      playerId: m.playerId,
      name: m.name,
      ready: m.ready,
      isBot: m.kind === "bot",
      connected: connected.has(m.playerId) || m.kind === "bot",
    }));
    broadcast(roomId, {
      type: "lobby",
      players,
      ownerId: room.ownerId ?? "",
      capacity: room.boardSize,
      options: room.options,
    });
  }

  function dispatch(client: WsClient, message: ClientMessage): void {
    logger.info("WS message dispatch", {
      playerId: client.playerId,
      roomId: client.roomId,
      type: message.type,
    });

    const room = rooms.get(client.roomId);
    if (!room) {
      client.send({ type: "error", message: "room-not-found" });
      return;
    }

    if (!room.members.has(client.playerId)) {
      // Spectators watch read-only: the one thing they may ask for is a fresh
      // snapshot (protocol: resync works any time).
      if (message.type === "resync" && room.spectators.has(client.playerId)) {
        sendGameSnapshot(client);
        return;
      }
      client.send({ type: "error", message: "not-in-room" });
      return;
    }

    switch (message.type) {
      case "ready": {
        if (room.phase !== "lobby") {
          client.send({ type: "error", message: "not-in-lobby" });
          break;
        }
        const current = room.members.get(client.playerId);
        const result = setReady(room, client.playerId, !(current?.ready ?? false));
        if (result.ok) {
          rooms.set(client.roomId, result.room);
          broadcastLobby(client.roomId, result.room);
        } else {
          client.send({ type: "error", message: result.error });
        }
        break;
      }

      case "set_name": {
        if (room.phase !== "lobby") {
          client.send({ type: "error", message: "not-in-lobby" });
          break;
        }
        const result = renameMember(room, client.playerId, message.name);
        if (result.ok) {
          rooms.set(client.roomId, result.room);
          broadcastLobby(client.roomId, result.room);
        } else {
          client.send({ type: "error", message: result.error });
        }
        break;
      }

      case "set_options": {
        const result = setOptions(room, client.playerId, message.options);
        if (result.ok) {
          rooms.set(client.roomId, result.room);
          deps.persistOptions?.(client.roomId, result.room.options);
          broadcastLobby(client.roomId, result.room);
        } else {
          client.send({ type: "error", message: result.error });
        }
        break;
      }

      case "start": {
        if (!canStart(room, client.playerId)) {
          client.send({ type: "error", message: "cannot-start" });
          break;
        }
        const gameId = crypto.randomUUID();
        const startResult = startGame(room, client.playerId, gameId);
        if (startResult.ok) {
          rooms.set(client.roomId, startResult.room);
          startGameSession(client.roomId, startResult.room, gameId);
        } else {
          client.send({ type: "error", message: startResult.error });
        }
        break;
      }

      case "roll": {
        const session = gameSessions.get(client.roomId);
        if (!session) {
          client.send({ type: "error", message: "no-game" });
          break;
        }
        if (!requireActivePlayer(client, session)) break;
        const rollMsgs = handleRoll(session);
        for (const msg of rollMsgs) broadcast(client.roomId, msg);
        scheduleOrClear(client.roomId, session);
        break;
      }

      case "move": {
        const session = gameSessions.get(client.roomId);
        if (!session) {
          client.send({ type: "error", message: "no-game" });
          break;
        }
        if (!requireActivePlayer(client, session)) break;
        const moveMsgs = handleMove(session, message.tokenId);
        for (const msg of moveMsgs) broadcast(client.roomId, msg);
        scheduleOrClear(client.roomId, session);
        break;
      }

      case "resync": {
        // Client detected a desync (e.g. a dropped turn message, or timers
        // throttled while its tab was backgrounded) and asked for the truth.
        // Re-send the authoritative state to the requester only.
        sendGameSnapshot(client);
        break;
      }

      case "add_bot": {
        if (!requireLobbyOwner(client, room)) break;
        const result = addBotMember(room);
        if (result.ok) {
          rooms.set(client.roomId, result.room);
          broadcastLobby(client.roomId, result.room);
        } else {
          client.send({ type: "error", message: result.error });
        }
        break;
      }

      case "remove_player": {
        if (!requireLobbyOwner(client, room)) break;
        const result = removeMember(room, message.playerId);
        if (result.ok) {
          rooms.set(client.roomId, result.room);
          broadcastLobby(client.roomId, result.room);
        } else {
          client.send({ type: "error", message: result.error });
        }
        break;
      }

      case "back_to_lobby": {
        const result = returnToLobby(room, client.playerId, Date.now());
        if (!result.ok) {
          client.send({ type: "error", message: result.error });
          break;
        }
        rooms.set(client.roomId, result.room);
        // The finished game is over for good (its result stays persisted);
        // drop it so the lobby starts clean.
        clearTurnTimeout(client.roomId);
        gameSessions.delete(client.roomId);
        broadcastLobby(client.roomId, result.room);
        break;
      }

      case "rematch": {
        if (room.ownerId !== client.playerId) {
          client.send({ type: "error", message: "not-owner" });
          break;
        }
        const existingSession = gameSessions.get(client.roomId);
        if (!existingSession || existingSession.state.status !== "finished") {
          client.send({ type: "error", message: "game-not-finished" });
          break;
        }
        clearTurnTimeout(client.roomId);
        const newGameId = crypto.randomUUID();
        const rematchRoom: Room = {
          ...room,
          phase: "playing",
          gameId: newGameId,
          gameEndedAt: null,
        };
        rooms.set(client.roomId, rematchRoom);
        startGameSession(client.roomId, rematchRoom, newGameId);
        break;
      }

      case "debug_set_state":
        handleDebugSetState(debugCtx, client, message.scenario);
        break;

      case "debug_undo":
        handleDebugUndo(debugCtx, client);
        break;

      case "debug_set_dice":
        handleDebugSetDice(debugCtx, client, message.seat, message.value);
        break;
    }
  }

  /**
   * Bring one (re)connecting client in line with the authoritative game.
   * Shared by reconnect and resync. Returns the session, if any.
   */
  function sendGameSnapshot(client: WsClient): GameSession | undefined {
    const session = gameSessions.get(client.roomId);
    if (!session) return undefined;
    client.send({ type: "state", state: session.state, deadline: session.turnDeadline });
    if (session.state.status === "finished") {
      // The client may have missed the "finished" broadcast (dropped socket,
      // locked phone): replay it so it can leave the board for the result.
      client.send({ type: "finished", standings: session.state.standings });
    } else if (session.state.status === "rolling") {
      // A turn message is only safe while awaiting a roll — sending one
      // mid-move would force the client back to "rolling", causing the next
      // roll attempt to be rejected with "not-rolling". Replay the live turn's
      // deadline (not a fresh one) so the clock never extends past the server's.
      client.send({ type: "turn", seat: session.state.activeSeat, deadline: session.turnDeadline });
    }
    return session;
  }

  function broadcast(roomId: string, msg: ServerMessage): void {
    for (const client of clients) {
      if (client.roomId === roomId) {
        client.send(msg);
      }
    }
  }

  function addClient(client: WsClient): void {
    clients.add(client);
    // Track as connected
    const connected = connectedPlayers.get(client.roomId) ?? new Set();
    connected.add(client.playerId);
    connectedPlayers.set(client.roomId, connected);
  }

  function removeClient(client: WsClient): void {
    clients.delete(client);
    // A player can briefly hold two sockets (a reconnect that opens before the
    // old socket's close arrives, or a second tab) — they stay connected until
    // their last socket closes.
    if (hasOpenSocket(client.roomId, client.playerId)) return;
    const connected = connectedPlayers.get(client.roomId);
    if (connected) {
      connected.delete(client.playerId);
    }
  }

  function hasOpenSocket(roomId: string, playerId: string): boolean {
    for (const c of clients) {
      if (c.roomId === roomId && c.playerId === playerId) return true;
    }
    return false;
  }

  function handleClose(client: WsClient): void {
    removeClient(client);
    // Still connected through another socket: nothing changed for the others.
    if (hasOpenSocket(client.roomId, client.playerId)) return;
    const room = rooms.get(client.roomId);
    if (!room) return;

    if (room.phase === "lobby") {
      // Retain the member as disconnected — ownership and the seat are preserved
      // so the player (including the owner) can reconnect. removeClient already
      // cleared their connection flag; re-broadcast so others see them greyed out.
      // The room itself is reclaimed by the idle-expiry sweep once nobody is
      // connected anymore.
      broadcastLobby(client.roomId, room);
    } else if (room.phase === "playing") {
      // In-game disconnect: broadcast presence update
      const seat =
        room.members.get(client.playerId)?.kind === "bot"
          ? undefined
          : gameSessions.get(client.roomId)?.state.seats.find((s) => s.playerId === client.playerId)
              ?.index;
      if (seat !== undefined) {
        broadcast(client.roomId, { type: "presence", seat, connected: false });
      }
    }
  }

  return {
    dispatch,
    broadcast,
    broadcastLobby,
    addClient,
    removeClient,
    handleClose,
    hasConnectedPlayers,
    forgetRoom,
    getGameSession,
    sendGameSnapshot,
    restoreSession,
  };

  function hasConnectedPlayers(roomId: string): boolean {
    return (connectedPlayers.get(roomId)?.size ?? 0) > 0;
  }

  function forgetRoom(roomId: string): void {
    connectedPlayers.delete(roomId);
    gameSessions.delete(roomId);
    clearTurnTimeout(roomId);
  }

  function getGameSession(roomId: string): GameSession | undefined {
    return gameSessions.get(roomId);
  }
}
