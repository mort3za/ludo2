<script setup lang="ts">
/**
 * The board: composition only. The game data becomes a scene, the canvas draws
 * it, and invisible buttons over the legal tokens take the input. The engine is
 * in board-engine/; see decisions/0008.
 */
import { computed } from "vue";
import type { Seat, Token } from "@ludo/shared";
import type { MovingPath } from "@/features/match/use-game-animation";
import BoardCanvas from "./BoardCanvas.vue";
import BoardTokenButtons from "./BoardTokenButtons.vue";
import { computeBoardScene } from "./board-engine/scene";

const props = defineProps<{
  boardSize: number;
  localSeat?: number;
  tokens?: Token[];
  legalTokenIds?: string[];
  animatingTokenId?: string;
  hiddenStackBadgeCellId?: string;
  seats?: Seat[];
  /** Cells where the legal tokens would land, drawn as dashed ghosts. */
  ghostCells?: string[];
  /** Color of the ghosts (the local player's color). */
  ghostColor?: string;
  /** The move in progress: the token glides along it. */
  movingPath?: MovingPath | null;
}>();

const emit = defineEmits<{
  move: [tokenId: string];
}>();

const reducedMotion =
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const scene = computed(() => computeBoardScene({ ...props, reducedMotion }));
const unitPercent = computed(() => 100 / (2 * scene.value.half));
</script>

<template>
  <div
    class="board"
    :class="scene.panel === 'square' ? 'board--square' : 'board--circle'"
    :style="{ '--unit': `${unitPercent}%` }"
  >
    <BoardCanvas :scene="scene" />
    <BoardTokenButtons :scene="scene" @move="emit('move', $event)" />
    <div v-if="$slots.center" class="board-center"><slot name="center" /></div>
  </div>
</template>

<style scoped>
.board {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  contain: layout;
}

/* The board's own static shadow, drawn once. */
.board--square {
  border-radius: 10.34%; /* 1.5 / 14.5: the panel's corner */
  box-shadow: var(--shadow-glass-lg);
}
.board--circle {
  border-radius: 50%;
  box-shadow: var(--shadow-glass-lg);
}

/* Center disc content (the spectators' die): 1.3 units wide. */
.board-center {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(var(--unit) * 1.3);
  height: calc(var(--unit) * 1.3);
  translate: -50% -50%;
  z-index: 5;
}
</style>
