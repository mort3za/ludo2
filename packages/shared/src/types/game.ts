import type { PlayerColor, SeatState } from "./player.js";
import type { BotPersonality } from "./ai.js";

/** Cell ID — slash-delimited string: Y/<seat>/<slot>, T/<index>, H/<seat>/<i> */
export type Cell = string;

export type GameStatus = "waiting" | "tiebreaker" | "rolling" | "moving" | "finished";

export interface Token {
  id: string;
  color: PlayerColor;
  cell: Cell;
}

export interface Seat {
  index: number;
  state: SeatState;
  color: PlayerColor;
  playerId: string | null;
  isBot: boolean;
  personality?: BotPersonality;
  /** Display name, snapshotted from the lobby member when the game starts. */
  name?: string;
}

/** Per-game options chosen in the lobby before the game starts. */
export interface GameOptions {
  /**
   * When true, two same-color tokens on a track cell form a wall: opponents
   * can neither pass over it nor land on it. Default off. Either way a cell
   * with two or more opponent tokens is never captured — only a lone token is.
   */
  wallEnabled: boolean;
  /**
   * When true, a human's turn is resolved automatically when only one legal
   * move exists. Default on. Bots always auto-resolve regardless.
   */
  autoMoveEnabled: boolean;
  /**
   * When true, each turn is capped by the 30s turn timer; when false, players
   * have unlimited time and missed-turn kicks are disabled. Default off.
   */
  timerEnabled: boolean;
  /**
   * When true, a player cannot deploy another token out of the yard while one
   * of their own tokens already sits on their start square. Default on.
   */
  startGuardEnabled: boolean;
  /**
   * When true, rolling three consecutive 6s forfeits the turn (i.e. a maximum
   * of two 6s in a row are allowed). Default off.
   */
  consecutiveSixLimitEnabled: boolean;
}

export interface GameState {
  gameId: string;
  status: GameStatus;
  seats: Seat[];
  tokens: Token[];
  activeSeat: number;
  diceValue: number | null;
  consecutiveSixes: number;
  standings: number[];
  options: GameOptions;
}
