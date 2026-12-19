import type { GameState, PlayerColor } from "@ludo/shared";
import type { SoundName } from "@/shared/lib/use-sound";

/**
 * Which capture sound a viewer hears. The active seat made the capture: it
 * hears the joyful cue, the owner of the captured token the sad one, and
 * everyone else (other players, spectators) a surprised "wow".
 */
export function captureCue(
  state: GameState,
  mySeat: number | null,
  capturedColor: PlayerColor,
): SoundName {
  if (mySeat === null) return "tokenCaptureWow";
  if (mySeat === state.activeSeat) return "tokenCaptureWin";
  const myColor = state.seats.find((s) => s.index === mySeat)?.color;
  return myColor === capturedColor ? "tokenCaptureSad" : "tokenCaptureWow";
}
