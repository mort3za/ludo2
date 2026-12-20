<script setup lang="ts">
import { computed, nextTick, ref, watch, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { DICE_HITS_MS, TIMINGS } from "@ludo/shared";
import { playSound, type SoundStart } from "@/shared/lib/use-sound";
import { SETTLE_KEYFRAMES, SETTLE_MS, buildThrowKeyframes } from "./dice-throw";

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
    /** Another player's die: its sound plays as if from across the table. */
    distant?: boolean;
  }>(),
  { interactive: true, rollNonce: 0, color: undefined, distant: false },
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

/** Currently displayed face (the static one; the strip shows the others while rolling). */
const face = ref(props.value ?? 5);
/**
 * idle: static face. shaking: tapped, waiting for the server's `rolled`.
 * throwing: the die bounces on the hit times of DICE_HITS_MS.
 */
const phase = ref<"idle" | "shaking" | "throwing">("idle");
const rolling = computed(() => phase.value !== "idle");

const bodyEl = ref<HTMLElement | null>(null);
const stripEl = ref<HTMLElement | null>(null);

let safetyTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Hard cap on how long the dice may roll. A roll is normally stopped by the
 * reveal (`value` arriving TIMINGS.diceReveal after the roll). Defense-in-depth
 * in case that settle signal is ever lost (e.g. iOS Safari suspends the page
 * mid-roll), leaving the dice rolling forever. The watcher self-corrects the
 * face if the real value arrives afterwards.
 */
const MAX_SPIN_MS = 4000;

/**
 * Faces shown while the die shakes. They sit in one strip that a CSS
 * animation slides in steps (compositor-only): no timer, no re-render and no
 * repaint per face, unlike changing the face from JavaScript every 75 ms.
 */
const STRIP_FACES = [3, 6, 1, 4, 2, 5];
const stripFaces = ref(STRIP_FACES);

/**
 * Longest wait for the dice sound before the throw starts without it. The
 * sound is normally loaded and starts at once; this only covers a file that
 * is still loading, so the die never waits on the network.
 */
const MAX_SOUND_WAIT_MS = 150;

/** Running Web Animations (the throw's body and faces, then the settle pop). */
let animations: Animation[] = [];
/**
 * A throw is under way: waiting for its sound, or animating up to the last
 * hit. `value` waits for it to end, so the landing is never cut short.
 */
let throwRunning = false;
let pendingValue: number | null = null;
let throwToken = 0;

function cancelAnimations() {
  throwToken++;
  for (const a of animations) a.cancel();
  animations = [];
}

function armSafetyTimer() {
  if (safetyTimer) clearTimeout(safetyTimer);
  safetyTimer = setTimeout(() => {
    safetyTimer = null;
    if (rolling.value) settle(props.value ?? face.value);
  }, MAX_SPIN_MS);
}

/** Tapped: shake until the server's `rolled` arrives. */
function startShake() {
  if (rolling.value) return;
  phase.value = "shaking";
  stripFaces.value = STRIP_FACES;
  armSafetyTimer();
}

/** When the dice sound will be heard; null if muted, blocked or slower than the wait. */
function startSound(): Promise<SoundStart | null> {
  return Promise.race([
    playSound("diceRoll", { distant: props.distant }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), MAX_SOUND_WAIT_MS)),
  ]);
}

/** The throw reached its last hit: show the value if it is already here. */
function endThrow(token: number) {
  if (token !== throwToken) return;
  throwRunning = false;
  if (pendingValue !== null) settle(pendingValue);
}

/**
 * `rolled` arrived (every seat, including the spectator's die): throw the die.
 * Two Web Animations over TIMINGS.diceReveal, both built from DICE_HITS_MS: the
 * body bounces, and the face strip jumps to a new face at each hit. The last
 * hit is the landing; `value` arrives then and the static face takes over.
 *
 * The dice sound is the clock. Its impacts fall on DICE_HITS_MS too, so the
 * throw starts on the document timeline at the moment the sound comes out of
 * the speaker (`audibleAt`, a few ms ahead): each bounce falls on its impact.
 */
async function startThrow() {
  cancelAnimations();
  throwRunning = true;
  pendingValue = null;
  armSafetyTimer();
  const token = throwToken;
  const sound = await startSound();
  if (token !== throwToken) return;
  // Hits 1..n-1 each tip the die onto another face; the real one comes last.
  const others = [1, 2, 3, 4, 5, 6]
    .filter((f) => f !== face.value)
    .sort(() => Math.random() - 0.5)
    .slice(0, DICE_HITS_MS.length - 1);
  stripFaces.value = [face.value, ...others];
  phase.value = "throwing";
  await nextTick();
  const faces = stripEl.value;
  if (token !== throwToken) return;
  if (phase.value !== "throwing" || !faces?.animate) {
    // Nothing to animate (no Web Animations): the value settles it.
    endThrow(token);
    return;
  }
  const keyframes = buildThrowKeyframes(DICE_HITS_MS, TIMINGS.diceReveal);
  // "both": until the sound is heard, the die holds its first pose.
  const options = { duration: TIMINGS.diceReveal, fill: "both" as const };
  const facesAnimation = faces.animate(keyframes.faces, options);
  animations = [facesAnimation];
  if (!prefersReducedMotion()) animations.push(bodyEl.value!.animate(keyframes.body, options));
  // Both clocks count from the page's time origin, so this is exact.
  if (sound) for (const a of animations) a.startTime = sound.audibleAt;
  facesAnimation.onfinish = () => endThrow(token);
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Stop rolling and show the rolled face, with a brief "thunk" pop. */
function settle(final: number) {
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
  const wasRolling = rolling.value;
  cancelAnimations();
  throwRunning = false;
  phase.value = "idle";
  face.value = final;
  pendingValue = null;
  // Started in the same task as the cancel, so no frame shows the plain die in between.
  if (wasRolling && !prefersReducedMotion() && bodyEl.value?.animate) {
    animations = [
      bodyEl.value.animate(SETTLE_KEYFRAMES, {
        duration: SETTLE_MS,
        easing: "ease-out",
      }),
    ];
  }
}

// Settle to the revealed face. A null value (idle / not-yet-rolled, e.g. from a
// reconnect resync) is intentionally a no-op here — it must not start a roll.
// During a throw the value waits for the last hit, so the landing is never cut short.
watch(
  () => props.value,
  (val) => {
    if (val === null) return;
    if (throwRunning) pendingValue = val;
    else settle(val);
  },
);

// Free to roll again while still shaking, with no throw started: the server
// answered without a `rolled` (the tap was lost, e.g. on a dead socket). Stop
// at once instead of shaking until MAX_SPIN_MS.
watch(
  () => props.canRoll,
  (canRoll) => {
    if (!canRoll || phase.value !== "shaking" || throwRunning) return;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    phase.value = "idle";
  },
);

// The throw is driven solely by an explicit roll event, never by `value`.
watch(
  () => props.rollNonce,
  () => void startThrow(),
);

/**
 * Roll, from a tap or the Space key. Shaking starts at once: the value-driven
 * watch can't be relied on for this, because on the very first roll `value` is
 * already null, so the server's `value → null` reset is a no-op and nothing
 * would move. Shaking at once also makes the dice feel responsive ahead of the
 * server round-trip.
 */
function roll() {
  if (!props.canRoll || props.interactive === false) return;
  startShake();
  emit("roll");
}

defineExpose({ roll });

onUnmounted(() => {
  cancelAnimations();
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
      'dice--shaking': phase === 'shaking',
    }"
    :style="{ '--dice-ring': color ?? 'var(--color-accent)' }"
    @click="roll"
  >
    <span class="dice__ring" />
    <span ref="bodyEl" class="dice__body">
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
        <span ref="stripEl" class="dice__strip">
          <svg v-for="(f, n) in stripFaces" :key="n" viewBox="0 0 100 100">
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
 * Only transform and opacity animate, so the browser promotes the moving
 * parts to a compositor layer while they run and nothing is repainted per
 * frame. The shake is a CSS animation; the throw and the settle pop are Web
 * Animations (see dice-throw.ts), played from the script.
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
  /* iOS Safari still zoomed on a double tap here with the global
     `manipulation`: the parts under the finger animate on their own layer and
     the SVG swaps. Taps land on the button itself, and the die takes no
     pan or zoom gesture at all. */
  touch-action: none;
}
.dice > * {
  pointer-events: none;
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

/*
 * The faces: a strip, one face tall per face. While shaking, a CSS animation
 * slides it in six steps; while throwing, a Web Animation jumps it at each hit.
 */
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
}
.dice--shaking .dice__strip {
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
 * The shake jumps between four poses in step with the face strip (75 ms each)
 * instead of rotating smoothly. It reads as a die shaking in a cup, and the GPU
 * only has to draw when the pose or face changes (~13 frames/s, not 120).
 */
.dice--shaking .dice__body {
  animation: dice-rattle 300ms steps(1, end) infinite;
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

@media (prefers-reduced-motion: reduce) {
  .dice--shaking .dice__body {
    animation: none;
  }
  /* The faces still change: in slow steps while shaking, at each hit while throwing. */
  .dice--shaking .dice__strip {
    animation-duration: 1.2s;
  }
}
</style>
