<script setup lang="ts">
import { ref, watch, computed } from "vue";
import { useI18n } from "vue-i18n";
import type { PlayerColor } from "@ludo/shared";
import { playerColorHex } from "@/entities/game/board-geometry";

const props = defineProps<{
  /** A new object per capture, so the same color captured twice still re-shows. */
  capture?: { color: PlayerColor };
}>();

const { t } = useI18n();

const isVisible = ref(false);
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

const displayName = computed(() => (props.capture ? t(`colors.${props.capture.color}`) : ""));

watch(
  () => props.capture,
  (newCapture) => {
    if (dismissTimer) clearTimeout(dismissTimer);

    if (newCapture) {
      isVisible.value = true;
      dismissTimer = setTimeout(() => {
        isVisible.value = false;
        dismissTimer = null;
      }, 3000);
    } else {
      isVisible.value = false;
    }
  },
);
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <Transition name="toast">
      <div v-if="isVisible && capture" class="toast glass-strong">
        <span class="toast-dot" :style="{ background: playerColorHex(capture.color) }" />
        {{ t("match.captureSentHome", { color: displayName }) }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  inset-inline: 0;
  top: max(12px, env(safe-area-inset-top));
  z-index: 50;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 16px 0 10px;
  border-radius: var(--radius-pill);
  font-size: var(--text-body-sm);
  font-weight: 600;
  color: var(--color-text-primary);
}

.toast-dot {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 4px rgba(255, 255, 255, 0.55);
}

/* Enters and leaves the same way: from above, transform and opacity only. */
.toast-enter-active,
.toast-leave-active {
  transition:
    transform 400ms var(--ease-out),
    opacity 400ms var(--ease-out);
}
.toast-enter-from,
.toast-leave-to {
  transform: translateY(-120%);
  opacity: 0;
}
</style>
