<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";

const props = withDefaults(
  defineProps<{
    /** Settled dice value (1–6), or null while no roll has resolved yet / rolling. */
    value: number | null;
    /**
     * Counter bumped once per actual roll to trigger the spin animation. Spinning
     * is driven by this — never by `value` going null — so a reconnect state resync
     * (which can carry `value: null` for an idle turn) doesn't phantom-spin.
     */
    rollNonce?: number;
    /** Whether the local player may roll right now. */
    canRoll: boolean;
    /** Active seat color, used for the ring around the die. */
    color?: string;
    /** False for a display-only die (spectators): no button, hidden from assistive tech. */
    interactive?: boolean;
  }>(),
  { interactive: true, rollNonce: 0, color: undefined },
);

const { t } = useI18n();

const emit = defineEmits<{
  roll: [];
}>();

/** Standard pip layout per face, in a 0–100 SVG grid. */
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 48]],
  2: [
    [27, 25],
    [73, 71],
  ],
  3: [
    [27, 25],
    [50, 48],
    [73, 71],
  ],
  4: [
    [27, 25],
    [73, 25],
    [27, 71],
    [73, 71],
  ],
  5: [
    [27, 25],
    [73, 25],
    [50, 48],
    [27, 71],
    [73, 71],
  ],
  6: [
    [27, 25],
    [73, 25],
    [27, 48],
    [73, 48],
    [27, 71],
    [73, 71],
  ],
};

/** Currently displayed face (changes rapidly while rolling). */
const face = ref(props.value ?? 5);
const rolling = ref(false);
const landed = ref(false);

let landedTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Hard cap on how long the dice may tumble. A spin is normally stopped by the
 * reveal (`value` arriving ~800ms after the roll). Defense-in-depth in case that
 * settle signal is ever lost (e.g. iOS Safari suspends the page mid-roll),
 * leaving the dice spinning forever. The watcher self-corrects the face if the
 * real value arrives afterwards.
 */
const MAX_SPIN_MS = 4000;

/**
 * Faces shown while the die tumbles. They sit in one strip that a CSS
 * animation slides in steps (compositor-only): no timer, no re-render and no
 * repaint per face, unlike changing the face from JavaScript every 75 ms.
 */
const STRIP_FACES = [3, 6, 1, 4, 2, 5];

/**
 * Start tumbling. Stopped by the reveal (`value` arriving ~800 ms after the
 * roll), or by the safety timer if that signal is ever lost.
 */
function startSpin() {
  if (rolling.value) return;
  rolling.value = true;
  landed.value = false;
  if (safetyTimer) clearTimeout(safetyTimer);
  safetyTimer = setTimeout(() => {
    safetyTimer = null;
    if (rolling.value) settle(props.value ?? face.value);
  }, MAX_SPIN_MS);
}

/** Stop tumbling and snap to the rolled face with a brief "thunk" pop. */
function settle(final: number) {
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  rolling.value = false;
  face.value = final;
  landed.value = true;
  if (landedTimer) clearTimeout(landedTimer);
  landedTimer = setTimeout(() => {
    landed.value = false;
    landedTimer = null;
  }, 320);
}

// Settle to the revealed face. A null value (idle / not-yet-rolled, e.g. from a
// reconnect resync) is intentionally a no-op here — it must not start a spin.
watch(
  () => props.value,
  (val) => {
    if (val !== null) settle(val);
  },
);

// The spin is driven solely by an explicit roll event, never by `value`.
watch(
  () => props.rollNonce,
  () => startSpin(),
);

/**
 * Start tumbling immediately on click. The value-driven watch can't be relied
 * on for this: on the very first roll `value` is already null, so the server's
 * `value → null` reset is a no-op and the spin would never start. Spinning on
 * click also makes the dice feel responsive ahead of the server round-trip.
 */
function onClick() {
  if (!props.canRoll || props.interactive === false) return;
  startSpin();
  emit("roll");
}

onUnmounted(() => {
  if (landedTimer) clearTimeout(landedTimer);
  if (safetyTimer) clearTimeout(safetyTimer);
});
</script>

<template>
  <component
    :is="interactive === false ? 'div' : 'button'"
    :type="interactive === false ? undefined : 'button'"
    :disabled="interactive === false ? undefined : !canRoll"
    :aria-label="
      interactive === false ? undefined : canRoll ? t('match.rollDice') : t('match.dice')
    "
    :aria-hidden="interactive === false ? 'true' : undefined"
    class="dice"
    :class="{
      'dice--ready': canRoll && !rolling,
      'dice--rolling': rolling,
      'dice--landed': landed,
    }"
    :style="{ '--dice-ring': color ?? 'var(--color-accent)' }"
    @click="onClick"
  >
    <span class="dice__ring" />
    <span class="dice__body">
      <svg viewBox="0 0 100 100" class="dice__svg" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="dice-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--dice-top)" />
            <stop offset="100%" stop-color="var(--dice-bottom)" />
          </linearGradient>
        </defs>
        <!-- A thicker bottom edge gives depth without a blur filter. -->
        <rect x="2" y="6" width="96" height="92" rx="24" fill="var(--dice-side)" />
        <rect x="2" y="2" width="96" height="92" rx="24" fill="url(#dice-face)" />
        <rect
          x="2.75"
          y="2.75"
          width="94.5"
          height="90.5"
          rx="23.3"
          fill="none"
          stroke="#fff"
          stroke-opacity="0.7"
          stroke-width="1.5"
        />
        <template v-if="!rolling">
          <circle
            v-for="([cx, cy], i) in PIPS[face]"
            :key="i"
            :cx="cx"
            :cy="cy"
            r="8.2"
            fill="var(--dice-pip)"
          />
        </template>
      </svg>
      <span v-if="rolling" class="dice__window" aria-hidden="true">
        <span class="dice__strip">
          <svg v-for="f in STRIP_FACES" :key="f" viewBox="0 0 100 100">
            <circle
              v-for="([cx, cy], i) in PIPS[f]"
              :key="i"
              :cx="cx"
              :cy="cy"
              r="8.2"
              fill="var(--dice-pip)"
            />
          </svg>
        </span>
      </span>
    </span>
  </component>
</template>

<style scoped>
/*
 * Only transform and opacity animate. The tumble, the face strip and the
 * settle are CSS animations, so the browser promotes them to a compositor
 * layer while they run and nothing is repainted per frame.
 */
.dice {
  position: relative;
  display: block;
  padding: 0;
  border: none;
  background: transparent;
  width: 100%;
  height: 100%;
  cursor: default;
  -webkit-tap-highlight-color: transparent;
}

.dice__body {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  transition: transform 100ms var(--ease-out);
}

.dice__svg {
  display: block;
  width: 100%;
  height: 100%;
}

/* The tumbling faces: a strip of six, one face tall, slid in six steps. */
.dice__window {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 24%;
}
.dice__strip {
  display: flex;
  flex-direction: column;
  width: 100%;
  animation: dice-faces 450ms steps(6, end) infinite;
}
.dice__strip svg {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  flex: none;
}

@keyframes dice-faces {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-100%);
  }
}

/* Ring in the active seat's color, the gap concentric with the die's radius. */
.dice__ring {
  position: absolute;
  inset: -9%;
  border-radius: 32%;
  border: 2.5px solid var(--dice-ring);
  opacity: 0;
  transition: opacity 200ms ease;
}

.dice--ready {
  cursor: pointer;
}
/* Static: no breathing loop while the player decides (the GPU stays idle). */
.dice--ready .dice__ring {
  opacity: 0.9;
}
.dice--ready:active .dice__body {
  transform: scale(0.97);
}
.dice:focus-visible {
  outline: none;
}
.dice:focus-visible .dice__ring {
  opacity: 1;
  border-color: var(--color-focus);
}

/*
 * The rattle jumps between four poses in step with the face strip (75 ms each)
 * instead of rotating smoothly. It reads as a die shaking in a cup, and the GPU
 * only has to draw when the pose or face changes (~13 frames/s, not 120).
 */
.dice--rolling .dice__body {
  animation: dice-rattle 300ms steps(1, end) infinite;
}

.dice--landed .dice__body {
  animation: dice-settle 220ms var(--ease-out);
}

@keyframes dice-rattle {
  0% {
    transform: rotate(-8deg) scale(1.04);
  }
  25% {
    transform: rotate(6deg) scale(1.07);
  }
  50% {
    transform: rotate(-4deg) scale(1.05);
  }
  75% {
    transform: rotate(8deg) scale(1.08);
  }
}

@keyframes dice-settle {
  from {
    transform: scale(1.08);
  }
  to {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dice--rolling .dice__body,
  .dice--landed .dice__body {
    animation: none;
  }
  /* The faces still change, but in slow steps. */
  .dice__strip {
    animation-duration: 1.2s;
  }
}
</style>
