import type { Cell, GameState, GameOptions } from "./game.js";

/** Messages sent from client to server */
export type ClientMessage =
  | { type: "ready" }
  | { type: "start" }
  | { type: "roll" }
  | { type: "move"; tokenId: string }
  /** Request a fresh authoritative state — recovers the client from any desync. */
  | { type: "resync" }
  | { type: "rematch" }
  /** Post-game: move the room back to its lobby for everyone (same members). */
  | { type: "back_to_lobby" }
  | { type: "add_bot" }
  | { type: "remove_player"; playerId: string }
  /** Lobby-only, owner-only: set the game options for the upcoming game. */
  | { type: "set_options"; options: GameOptions }
  /** Lobby-only: change the sender's own display name. */
  | { type: "set_name"; name: string }
  /** Dev-only: replace the live game state with a named test scenario. Ignored in production. */
  | { type: "debug_set_state"; scenario: string }
  /** Dev-only: undo the last roll/move/timeout, restoring the prior state. Ignored in production. */
  | { type: "debug_undo" }
  /** Dev-only: force the given seat's next roll to a fixed value (1-6). Ignored in production. */
  | { type: "debug_set_dice"; seat: number; value: number };

export interface LobbyPlayer {
  playerId: string;
  name: string;
  ready: boolean;
  isBot: boolean;
  connected: boolean;
}

/** Messages sent from server to client */
export type ServerMessage =
  | { type: "error"; message: string }
  | {
      type: "lobby";
      players: LobbyPlayer[];
      ownerId: string;
      capacity: number;
      options: GameOptions;
    }
  | {
      type: "state";
      state: GameState;
      /**
       * Live turn deadline (epoch ms, 0 = no timer), sent on reconnect/resync.
       * Mid-move no "turn" follows, so this is how the client keeps its countdown.
       */
      deadline?: number;
      /** Server epoch ms at send time, set when `deadline` is. See `serverNow` on "turn". */
      serverNow?: number;
    }
  | { type: "rolled"; seat: number; value: number }
  | { type: "moved"; tokenId: string; to: Cell; path: Cell[] }
  | { type: "captured"; tokenId: string; to: Cell }
  | { type: "presence"; seat: number; connected: boolean }
  | {
      type: "turn";
      seat: number;
      deadline: number;
      /**
       * Server epoch ms at send time, stamped by the transport. The client
       * keeps the offset to its own clock, so a wrong device clock does not
       * skew the countdown.
       */
      serverNow?: number;
    }
  /**
   * A seat finished while the game goes on. Carries the full standings so far,
   * so the client never has to work out a place itself. At game end "finished"
   * carries the standings instead.
   */
  | { type: "placed"; standings: number[] }
  | { type: "finished"; standings: number[] }
  | { type: "kicked"; seat: number };
