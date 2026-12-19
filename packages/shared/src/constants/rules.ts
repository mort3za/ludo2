/** Default lobby-configurable game options. */
export const DEFAULT_GAME_OPTIONS = {
  wallEnabled: false,
  autoMoveEnabled: true,
  timerEnabled: false,
  startGuardEnabled: true,
  consecutiveSixLimitEnabled: false,
} as const;

/** Default rule flags */
export const DEFAULT_RULES = {
  extraTurnOnSix: true,
  captureSendsHome: true,
  mustRollSixToStart: true,
  consecutiveSixLimit: 3,
} as const;

/** Timing defaults (milliseconds unless noted) */
export const TIMINGS = {
  /**
   * From the `rolled` message to the die landing on its value. The throw
   * animation and every pack's dice sound follow DICE_HITS_MS, whose last hit
   * is this landing.
   */
  diceReveal: 600,
  /**
   * Hold after the dice has already settled on its value. Pure dead time — no
   * animation is attached to it — and it gates the "moved" message, so every
   * extra millisecond here is a millisecond the token sits still after a roll.
   */
  diceShow: 300,
  turnPass: 500,
  /**
   * Time a token spends travelling one cell. Single source of truth: it is
   * both the delay between path steps and the CSS transition duration in
   * BoardView, so consecutive hops chain seamlessly into one glide. If the
   * transition were longer than the step delay, every hop would be cut off
   * mid-flight and the token would visibly trail its real cell.
   */
  tokenStep: 140,
  /**
   * Length of one on or off step of the legal-token halo flash. 250 ms gives
   * 2 flashes per second, under the WCAG 2.3.1 limit of 3 per second.
   */
  legalFlashStep: 250,
  /**
   * How long the halo flashes after the legal tokens change. Then it holds
   * still, so the GPU rests while the player thinks.
   */
  legalFlashDuration: 3000,
  turnTimeout: 30_000,
  kickAfterMisses: 3,
  // How long a finished game's room stays alive so players can view the result
  // and rematch on the same link before it's reclaimed.
  postGameWindow: 15 * 60_000,
  idleRoomExpiry: 15 * 60_000,
  // Absolute lifetime of a match link, measured from room creation. Once it
  // elapses the room is soft-deleted and the link stops resolving, whatever
  // phase it was in — the backstop for rooms the windows above never reclaim
  // (a "playing" room is never idle-expired).
  matchLifetime: 24 * 60 * 60_000,
  gameRetention: 24 * 60 * 60_000,
} as const;

/**
 * Moments (ms after the `rolled` message) when the thrown die hits the table.
 * The dice animation bounces and changes face on each hit, and every pack's
 * dice-roll.ogg has an impact at each one (scripts/sounds/build-dice-roll.ts),
 * so picture and sound stay in step. The gaps shrink like real bounces; the
 * last hit is the landing on the rolled value.
 */
export const DICE_HITS_MS = [200, 340, 440, 520, TIMINGS.diceReveal] as const;
