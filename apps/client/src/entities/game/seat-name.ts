import type { Seat } from "@ludo/shared";

type Translate = (key: string, named?: Record<string, unknown>) => string;

/** The name a seat shows everywhere: the player's name, else "AI" for a bot, else "Seat N". */
export function seatName(seat: Seat, t: Translate): string {
  return seat.name ?? (seat.isBot ? t("match.ai") : t("postgame.seat", { index: seat.index }));
}
