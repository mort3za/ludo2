<script setup lang="ts">
/**
 * Turn timer as a ring around the active player's avatar (the default slot),
 * plus a small seconds chip.
 *
 * Cost model: the ring moves in one-second steps, together with the seconds
 * chip — one tiny update per second, then nothing. A smooth CSS animation
 * would be compositor-only, but it still makes the GPU draw a frame on every
 * vsync for the whole 30 s turn; a step per second draws one frame per second.
 * The ring is two half-disc covers turned with a transform.
 *
 * Dev gate: the timer is off in development (server NODE_ENV gate + this
 * `import.meta.env.DEV` gate). Change both together.
 */
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { TIMINGS } from "@ludo/shared";
import { serverClockNow } from "@/shared/lib/server-clock";

const props = defineProps<{
  /** Server epoch time (ms) when the turn expires. 0 or undefined = no timer. */
  deadline?: number;
  /** Ring color (the seat color). */
  color?: string;
  /** Warn when remaining time drops below this threshold (ms). Default 5000. */
  warnThreshold?: number;
}>();

const { t } = useI18n();
const isDev = import.meta.env.DEV;

const remaining = ref(0);
let timerId: ReturnType<typeof setTimeout> | null = null;

const running = computed(() => !isDev && !!props.deadline && remaining.value > 0);
const seconds = computed(() => Math.max(0, Math.ceil(remaining.value / 1000)));
const warning = computed(
  () => remaining.value > 0 && remaining.value <= (props.warnThreshold ?? 5000),
);

/** Share of the turn already used, on the same whole second as the chip. */
const used = computed(() => {
  const total = TIMINGS.turnTimeout;
  return Math.min(1, Math.max(0, (total - seconds.value * 1000) / total));
});
/** The first cover sweeps the end half, then the second sweeps the start half. */
const firstTurn = computed(() => ({ transform: `rotate(${Math.min(used.value, 0.5) * 360}deg)` }));
const secondTurn = computed(() => ({
  transform: `rotate(${Math.max(0, used.value - 0.5) * 360}deg)`,
}));

function stop() {
  if (timerId) clearTimeout(timerId);
  timerId = null;
}

/** Update the seconds, then wake up again on the next whole second. */
function tick() {
  stop();
  if (!props.deadline) {
    remaining.value = 0;
    return;
  }
  remaining.value = Math.max(0, props.deadline - serverClockNow());
  if (remaining.value <= 0) return;
  const toNextSecond = remaining.value % 1000 || 1000;
  timerId = setTimeout(tick, toNextSecond + 5);
}

watch(() => props.deadline, tick, { immediate: true });
onUnmounted(stop);
</script>

<template>
  <div class="timer" :style="{ '--c': color ?? 'var(--color-accent)' }">
    <div v-if="running" class="timer-ring" aria-hidden="true">
      <span class="half half--end"><span class="cover cover--first" :style="firstTurn" /></span>
      <span class="half half--start"><span class="cover cover--second" :style="secondTurn" /></span>
    </div>
    <div class="timer-face"><slot /></div>
    <span
      v-if="running"
      class="timer-chip tnum"
      :class="warning && 'timer-chip--warn'"
      role="timer"
      :aria-label="`${seconds}${t('match.secondsSuffix')}`"
    >
      {{ seconds }}{{ t("match.secondsSuffix") }}
    </span>
  </div>
</template>

<style scoped>
.timer {
  position: relative;
  display: grid;
  place-items: center;
  padding: 5px;
  flex: none;
}

.timer-face {
  position: relative;
  z-index: 1;
  border-radius: 50%;
  /* A solid ring of panel color between the avatar and the timer ring. */
  box-shadow: 0 0 0 2px var(--color-surface);
}

/* Full ring in the seat color; the covers sweep over it as time runs out. */
.timer-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--c);
}

.half {
  position: absolute;
  inset: 0;
}
/* The window on the right half is filled first (clockwise from the top). The
   board never mirrors, and neither does this clock face. */
.half--end {
  clip-path: inset(0 0 0 50%);
}
.half--start {
  clip-path: inset(0 50% 0 0);
}

.cover {
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  background: var(--color-surface);
}
/* A half disc on the opposite side of its window, rotated into view. */
.cover--first {
  clip-path: inset(0 50% 0 0);
}
.cover--second {
  clip-path: inset(0 0 0 50%);
}

.timer-chip {
  position: absolute;
  bottom: -6px;
  left: 50%;
  translate: -50% 0;
  z-index: 2;
  min-width: 30px;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--c);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.35;
  text-align: center;
  box-shadow: 0 0 0 2px var(--color-surface);
}
.timer-chip--warn {
  background: var(--color-danger);
}
</style>
