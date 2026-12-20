<script setup lang="ts">
/**
 * The input and accessibility layer of the board: one invisible button over
 * each legal token. The canvas draws the tokens; these only take the tap, the
 * keyboard focus and the screen-reader label. Non-legal tokens get no button.
 *
 * Positions are in board units. Each button is a box of one unit, so
 * `translate(X * 100%, Y * 100%)` moves it X units — no pixel math, and it
 * scales with the board.
 */
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { Scene } from "./board-engine/scene";

const props = defineProps<{ scene: Scene }>();

const emit = defineEmits<{
  move: [tokenId: string];
}>();

const { t } = useI18n();

const unit = computed(() => `${100 / (2 * props.scene.half)}%`);

const buttons = computed(() =>
  props.scene.tokens
    .filter((token) => token.legal)
    .map((token) => ({
      id: token.id,
      cell: token.displayCell,
      label: t("match.moveToken", { color: t(`colors.${token.colorName}`) }),
      transform: `translate(${(token.cx - 0.5) * 100}%, ${(token.cy - 0.5) * 100}%)`,
    })),
);

const root = ref<HTMLElement | null>(null);

/**
 * Keyboard choice of a token: move the focus to the next legal token (step 1)
 * or the previous one (-1), wrapping around. False when no token is legal.
 */
function focusToken(step: 1 | -1): boolean {
  const all = [...(root.value?.querySelectorAll<HTMLButtonElement>(".token-button") ?? [])];
  if (all.length === 0) return false;
  const current = all.indexOf(document.activeElement as HTMLButtonElement);
  const next = current === -1 ? (step === 1 ? 0 : all.length - 1) : current + step;
  all[(next + all.length) % all.length]!.focus();
  return true;
}

defineExpose({ focusToken });
</script>

<template>
  <div ref="root" class="token-buttons" :style="{ '--unit': unit }">
    <button
      v-for="b in buttons"
      :key="b.id"
      type="button"
      class="token-button"
      :style="{ transform: b.transform }"
      :data-token="b.id"
      :data-cell="b.cell"
      tabindex="0"
      :aria-label="b.label"
      @click="emit('move', b.id)"
    />
  </div>
</template>

<style scoped>
.token-buttons {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.token-button {
  position: absolute;
  left: 0;
  top: 0;
  width: var(--unit);
  height: var(--unit);
  padding: 0;
  border: 0;
  background: none;
  outline: none;
  pointer-events: auto;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

/* A larger, invisible hit area (about 44 px on a phone). */
.token-button::after {
  content: "";
  position: absolute;
  inset: -40%;
  border-radius: 50%;
}

/* The focus ring sits just outside the halo the canvas draws (1.2 units wide). */
.token-button:focus-visible::before {
  content: "";
  position: absolute;
  inset: -10%;
  border-radius: 50%;
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
</style>
