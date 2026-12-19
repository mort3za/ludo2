<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { GameState } from "@ludo/shared";

const props = defineProps<{
  state: GameState;
  mySeat: number;
  legalTokenIds: string[];
  actionLocked: boolean;
}>();

const { t } = useI18n();

const isMyTurn = computed(() => props.state.activeSeat === props.mySeat);

const activeSeat = computed(() =>
  props.state.seats.find((s) => s.index === props.state.activeSeat),
);

const activeSeatIsBot = computed(() => activeSeat.value?.isBot ?? false);

const phase = computed(() => {
  if (!isMyTurn.value || activeSeatIsBot.value) return "waiting" as const;
  if (props.actionLocked) return "locked" as const;
  if (props.state.status === "rolling") return "roll" as const;
  if (props.state.status === "moving") {
    if (props.legalTokenIds.length === 0) return "no-moves" as const;
    // A single move is auto-picked server-side only when auto-move is on;
    // otherwise the player must tap the token like any other pick.
    if (props.legalTokenIds.length === 1 && props.state.options.autoMoveEnabled)
      return "forced" as const;
    return "pick" as const;
  }
  return "waiting" as const;
});

/** 1-based place once this player has filled their home column, else null. */
const myPlace = computed(() => {
  const index = props.state.standings.indexOf(props.mySeat);
  return index === -1 ? null : index + 1;
});

const statusText = computed(() => {
  if (myPlace.value !== null) {
    return t("match.youFinished", {
      place: t(`postgame.ordinal.${myPlace.value}`),
    });
  }
  switch (phase.value) {
    case "waiting":
      if (activeSeatIsBot.value)
        return t("match.aiThinking", { seat: activeSeat.value?.index ?? "" });
      return t("match.theirTurn");
    case "locked":
      return t("match.waitingForDice");
    case "roll":
      return t("match.yourTurnRoll");
    case "no-moves":
      return t("match.noLegalMoves");
    case "forced":
      return t("match.onlyOneMove");
    case "pick":
      return t("match.yourTurnMove");
  }
});
</script>

<template>
  <div class="game-status min-w-0" aria-live="polite">
    <p class="text-title font-[620] text-text-primary">{{ statusText }}</p>
  </div>
</template>

<style scoped>
/*
 * Room for exactly two title lines, so the sheet keeps one height in every
 * state and locale (a long title may wrap). The board above never moves.
 */
.game-status {
  min-height: calc(2 * var(--text-title) * var(--text-title--line-height));
}
</style>
