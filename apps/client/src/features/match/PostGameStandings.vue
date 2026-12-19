<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { playerColorEdge, playerColorHex } from "@/entities/game/board-geometry";
import type { GameState, Seat } from "@ludo/shared";

const props = defineProps<{
  state: GameState;
  /** Current viewer's player id — used to show "You won!" when they placed first. */
  playerId?: string | null;
}>();

const { t } = useI18n();

/**
 * Occupied seats sorted by standings position (1st, 2nd, etc.); empty seats
 * excluded. Seats never placed (kicked) share the place after the last placed one.
 */
const rankedSeats = computed(() => {
  const result: { seat: Seat; rank: number }[] = [];
  const unplacedRank = props.state.standings.length + 1;
  for (const seat of props.state.seats) {
    if (seat.state === "empty") continue;
    const rank = props.state.standings.indexOf(seat.index);
    result.push({ seat, rank: rank >= 0 ? rank + 1 : unplacedRank });
  }
  return result.sort((a, b) => a.rank - b.rank);
});

/** Top three in rank order (CSS puts 1st in the middle, so screen readers keep the real order). */
const podium = computed(() => rankedSeats.value.slice(0, 3).filter((r) => r.rank <= 3));
const rest = computed(() => rankedSeats.value.filter((r) => !podium.value.includes(r)));

function seatName(seat: Seat): string {
  return seat.name ?? (seat.isBot ? t("match.ai") : t("postgame.seat", { index: seat.index }));
}

/** True when the viewer's seat placed first. */
const didWin = computed(() => {
  if (!props.playerId) return false;
  const mySeat = props.state.seats.find((s) => s.playerId === props.playerId);
  return mySeat !== undefined && props.state.standings[0] === mySeat.index;
});
</script>

<template>
  <section class="standings">
    <header class="text-center">
      <h2 class="text-display font-[660]">
        {{ didWin ? t("postgame.youWon") : t("postgame.gameOver") }}
      </h2>
    </header>

    <ol class="podium">
      <li
        v-for="({ seat, rank }, i) in podium"
        :key="seat.index"
        class="podium-col"
        :class="[`podium-col--${rank}`, `podium-col--at-${i}`]"
        :style="{ '--c': playerColorHex(seat.color), '--e': playerColorEdge(seat.color) }"
      >
        <span class="podium-token" aria-hidden="true" />
        <div class="podium-block" :class="rank === 1 ? 'glass-strong' : 'glass'">
          <span class="tnum text-heading font-[680]" :class="rank === 1 && 'text-accent'">
            {{ t(`postgame.ordinal.${rank}`) }}
          </span>
          <span class="mt-1.5 max-w-full truncate px-2 text-body font-[620]" dir="auto">{{
            seatName(seat)
          }}</span>
          <span
            v-if="seat.playerId && seat.playerId === playerId"
            class="text-caption text-text-muted"
          >
            {{ t("match.you") }}
          </span>
        </div>
      </li>
    </ol>

    <ol v-if="rest.length" class="rest glass">
      <li v-for="{ seat, rank } in rest" :key="seat.index" class="rest-row">
        <span class="tnum w-10 text-body font-[620] text-text-muted">{{
          t(`postgame.ordinal.${rank}`)
        }}</span>
        <span
          class="rest-dot"
          :style="{ background: playerColorHex(seat.color) }"
          aria-hidden="true"
        />
        <span class="flex-1 truncate text-body font-[620]" dir="auto">{{ seatName(seat) }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.standings {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
}

.podium {
  display: flex;
  align-items: end;
  gap: 8px;
}

.podium-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}

/* The token sits on top of its block. */
.podium-token {
  position: relative;
  z-index: 1;
  width: 52px;
  height: 52px;
  margin-bottom: -14px;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    var(--c) 52%,
    rgba(255, 255, 255, 0.88) 55% 68%,
    var(--c) 71% 90%,
    var(--e) 92% 99%,
    transparent 100%
  );
  box-shadow: 0 6px 10px -4px rgba(13, 26, 8, 0.35);
}
.podium-col--1 .podium-token {
  width: 66px;
  height: 66px;
}

.podium-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 136px;
  padding-top: 24px;
  border-radius: 22px 22px 14px 14px;
}
/* Visual order: the first place in the list stands in the middle, the second
   on the start side, the third on the end side. The list itself stays in rank
   order (ties share a rank, so this goes by position, not by rank). */
.podium-col--at-0 {
  order: 2;
  flex-grow: 1.12;
}
.podium-col--at-1 {
  order: 1;
}
.podium-col--at-2 {
  order: 3;
}
.podium-col--1 .podium-block {
  height: 200px;
}
.podium-col--2 .podium-block {
  height: 160px;
}

.rest {
  border-radius: 22px;
  padding: 4px 14px;
}
.rest-row {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 52px;
}
.rest-row + .rest-row {
  border-top: 0.5px solid var(--color-border);
}
.rest-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
}
</style>
