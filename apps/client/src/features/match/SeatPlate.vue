<script setup lang="ts">
/**
 * One player's plate on the match screen: avatar in the seat color (robot icon
 * for bots), name, connection, tokens home (4 pips) and — when it is this seat's
 * turn — the turn timer ring. Display only: everything comes from game state.
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { TOKENS_PER_PLAYER, type Seat } from "@ludo/shared";
import { seatName } from "@/entities/game/seat-name";
import { playerColorHex } from "@/entities/game/board-geometry";
import TurnTimer from "./TurnTimer.vue";

const props = defineProps<{
  seat: Seat;
  /** Tokens of this seat inside its home column. */
  homeCount: number;
  connected: boolean;
  active: boolean;
  /** Turn deadline; the ring shows only on the active plate. */
  deadline?: number;
  /** The viewer's own seat. */
  you?: boolean;
  /** "row" for the phone strip, "dense" when space is tight (5+ opponents), "rail" for side rails. */
  variant?: "row" | "dense" | "rail" | "self";
}>();

const { t } = useI18n();

const color = computed(() => playerColorHex(props.seat.color));
const vacant = computed(() => props.seat.state !== "active");
const name = computed(() => seatName(props.seat, t));
const initial = computed(() => name.value.trim().charAt(0).toUpperCase() || "?");
const away = computed(() => !props.seat.isBot && !props.connected && !vacant.value);
const size = computed(() =>
  props.variant === "rail" || props.variant === "self" ? 44 : props.variant === "dense" ? 26 : 28,
);
</script>

<template>
  <div
    class="plate"
    :class="[
      `plate--${variant ?? 'row'}`,
      active && 'plate--active',
      vacant && 'plate--vacant',
      $slots.dice && 'plate--has-dice',
    ]"
    :style="{ '--c': color }"
  >
    <TurnTimer :deadline="active ? deadline : undefined" :color="color">
      <span class="avatar" :style="{ width: `${size}px`, height: `${size}px` }">
        <svg
          v-if="seat.isBot"
          :width="size * 0.56"
          :height="size * 0.56"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="5" y="8.5" width="14" height="10" rx="3.2" />
          <path d="M12 5v3.5" />
          <circle cx="12" cy="4.5" r=".9" fill="currentColor" stroke="none" />
          <circle cx="9.4" cy="13.4" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="14.6" cy="13.4" r="1.15" fill="currentColor" stroke="none" />
        </svg>
        <span v-else :style="{ fontSize: `${Math.round(size * 0.42)}px` }">{{ initial }}</span>
        <span
          v-if="!seat.isBot && !vacant"
          class="presence"
          :class="connected ? 'presence--on' : 'presence--off'"
          :title="connected ? t('room.connected') : t('match.playerDisconnected')"
        />
      </span>
    </TurnTimer>

    <div class="plate-text">
      <div class="plate-name">
        <span class="truncate" dir="auto">{{ name }}</span>
        <span v-if="you" class="plate-you">· {{ t("match.you") }}</span>
        <span v-if="away" class="plate-away">{{ t("match.away") }}</span>
      </div>
      <div class="plate-home">
        <span class="pips" aria-hidden="true">
          <i v-for="n in TOKENS_PER_PLAYER" :key="n" :class="n <= homeCount && 'on'" />
        </span>
        <span class="sr-only" :aria-label="t('match.tokensHome', { count: homeCount })">
          {{ homeCount }}/{{ TOKENS_PER_PLAYER }}
        </span>
      </div>
    </div>

    <!-- The die, while it is this seat's turn. -->
    <div v-if="$slots.dice" class="plate-dice"><slot name="dice" /></div>
  </div>
</template>

<style scoped>
.plate {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding-block: 0;
  padding-inline: 3px 8px;
  border-radius: var(--radius-plate);
  background: var(--color-glass);
  border: 1px solid var(--color-glass-edge);
  box-shadow: var(--shadow-glass);
  transition: opacity 200ms ease;
}

.plate--row {
  height: 58px;
}
.plate--dense {
  height: 46px;
  gap: 2px;
  padding-inline-end: 6px;
}
.plate--rail {
  padding-block: 8px;
  padding-inline: 6px 14px;
  gap: 10px;
  border-radius: var(--radius-card);
}
/* My own plate sits inside the sheet: no second glass layer. */
.plate--self {
  padding: 0;
  gap: 10px;
  background: none;
  border: 0;
  box-shadow: none;
}

.plate--active:not(.plate--self) {
  background: var(--color-glass-strong);
  outline: 1.5px solid var(--c);
  outline-offset: -1.5px;
}

.plate-dice {
  flex: none;
  width: 36px;
  height: 36px;
}
.plate--dense .plate-dice {
  width: 28px;
  height: 28px;
}
.plate--rail .plate-dice {
  width: 40px;
  height: 40px;
}
/* The phone strip has little room: while this player has the die, the pips give
   way and the name shows whole or not at all (the status line names the player).
   The pips keep their space, so the name does not move. */
.plate--has-dice:is(.plate--row, .plate--dense) .plate-home {
  visibility: hidden;
}
.plate--has-dice:is(.plate--row, .plate--dense) .plate-name {
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 0;
  /* The page's own line height, so the name sits where it does on other plates. */
  line-height: 1.5;
  height: 1.5em;
  overflow: hidden;
}
/* An empty first item: a name too long for the line wraps after it, onto the clipped line. */
.plate--has-dice:is(.plate--row, .plate--dense) .plate-name::before {
  content: "";
  height: 100%;
}
.plate--has-dice:is(.plate--row, .plate--dense) .plate-name .truncate {
  flex: none;
}

.plate--vacant {
  opacity: 0.5;
}

.avatar {
  position: relative;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--c);
  color: #fff;
  font-weight: 680;
  letter-spacing: -0.02em;
}

.presence {
  position: absolute;
  inset-inline-end: -2px;
  bottom: -2px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2.5px solid var(--color-surface);
}
.presence--on {
  background: var(--color-presence-on);
}
.presence--off {
  background: var(--color-presence-off);
}

.plate-text {
  min-width: 0;
  flex: 1;
}

.plate-name {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: var(--text-body-sm);
  font-weight: 620;
  letter-spacing: -0.002em;
  color: var(--color-text-primary);
}
.plate--rail .plate-name,
.plate--self .plate-name {
  font-size: var(--text-body);
}
.plate--dense .plate-name {
  font-size: var(--text-caption);
}

.plate-name .truncate {
  min-width: 0;
}

/* "· you" shows whole or not at all: when it does not fit after the name, it
   wraps to a second line that the one-line box clips. The name truncates. */
.plate--self .plate-name {
  flex-wrap: wrap;
  align-content: flex-start;
  line-height: 1.4;
  height: 1.4em;
  overflow: hidden;
}

.plate-you {
  flex: none;
  white-space: nowrap;
  font-weight: 520;
  color: var(--color-text-muted);
}

.plate-away {
  flex: none;
  padding: 1px 5px;
  border-radius: var(--radius-pill);
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.plate-home {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: var(--text-caption);
  color: var(--color-text-muted);
}

.pips {
  display: flex;
  gap: 3px;
}
.pips i {
  width: 6px;
  height: 6px;
  border-radius: 2px;
  background: var(--color-fill-2);
}
.pips i.on {
  background: var(--c);
}
</style>
