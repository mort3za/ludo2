<script setup lang="ts">
/**
 * The board: composition only. The game data becomes a scene, the canvas draws
 * it, and invisible buttons over the legal tokens take the input. The engine is
 * in board-engine/; see decisions/0008.
 */
import { computed, ref } from "vue";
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

const tokenButtons = ref<InstanceType<typeof BoardTokenButtons> | null>(null);

defineExpose({
  /** Move the keyboard focus to the next (1) or previous (-1) legal token; false when none. */
  focusToken: (step: 1 | -1): boolean => tokenButtons.value?.focusToken(step) ?? false,
});
</script>

<template>
  <div class="board" :class="scene.panel === 'square' ? 'board--square' : 'board--circle'">
    <BoardCanvas :scene="scene" />
    <BoardTokenButtons ref="tokenButtons" :scene="scene" @move="emit('move', $event)" />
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
</style>
