<script setup lang="ts">
import { ref, computed, onUnmounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { serverClockNow } from "@/shared/lib/server-clock";

const { t } = useI18n();

const props = defineProps<{
  /** Server epoch time (ms) when the turn expires. 0 or undefined = no timer. */
  deadline?: number;
  /** Warn when remaining time drops below this threshold (ms). Default 5000. */
  warnThreshold?: number;
}>();

const remaining = ref(0);
let timerId: ReturnType<typeof setInterval> | null = null;
const isDev = import.meta.env.DEV;

const threshold = computed(() => props.warnThreshold ?? 5000);
const isWarning = computed(() => remaining.value > 0 && remaining.value <= threshold.value);
const displaySeconds = computed(() => Math.max(0, Math.ceil(remaining.value / 1000)));

function tick() {
  if (!props.deadline) {
    remaining.value = 0;
    return;
  }
  remaining.value = Math.max(0, props.deadline - serverClockNow());
  if (remaining.value <= 0 && timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}

watch(
  () => props.deadline,
  (d) => {
    if (timerId) clearInterval(timerId);
    if (d && d > serverClockNow()) {
      tick();
      timerId = setInterval(tick, 100);
    } else {
      remaining.value = 0;
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (timerId) clearInterval(timerId);
});
</script>

<template>
  <div
    v-if="!isDev && deadline && remaining > 0"
    class="font-sans text-body-sm sm:text-heading tabular-nums transition-colors"
    :class="isWarning ? 'text-danger animate-pulse' : 'text-text-muted'"
  >
    {{ displaySeconds }}{{ t("match.secondsSuffix") }}
  </div>
</template>
