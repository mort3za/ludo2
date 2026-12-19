<script setup lang="ts">
/**
 * The visible board: one canvas, driven by a renderer. This adapter only wires
 * Vue to it — the scene in, the size and the theme from the browser.
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createBoardRenderer } from "./board-engine/renderer";
import type { BoardRenderer } from "./board-engine/renderer";
import type { Scene } from "./board-engine/scene";
import { readBoardTheme, watchBoardTheme } from "./board-engine/theme";

const props = defineProps<{ scene: Scene }>();

const canvas = ref<HTMLCanvasElement>();
let renderer: BoardRenderer | null = null;
let stopTheme: (() => void) | null = null;
let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
  const el = canvas.value!;
  const r = (renderer = createBoardRenderer(el));
  const fit = () => r.resize(el.clientWidth, window.devicePixelRatio || 1);

  r.setTheme(readBoardTheme(el));
  stopTheme = watchBoardTheme(el, (theme) => r.setTheme(theme));
  fit();
  r.setScene(props.scene);
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(el);
  }
});

watch(
  () => props.scene,
  (scene) => renderer?.setScene(scene),
  { flush: "post" },
);

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  stopTheme?.();
  renderer?.destroy();
  renderer = null;
});
</script>

<template>
  <canvas ref="canvas" class="board-canvas" aria-hidden="true" />
</template>

<style scoped>
.board-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
