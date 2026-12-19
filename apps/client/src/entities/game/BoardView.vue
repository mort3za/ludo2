<script setup lang="ts">
/**
 * The board: a static SVG (BoardArt) with an HTML layer of tokens, walls, stack
 * badges and landing ghosts above it.
 *
 * Why HTML for the moving parts: a transform on an HTML element is moved by the
 * compositor in every engine — no style, layout or paint work per frame. A
 * transform on an element *inside* an SVG is not reliably composited (WebKit,
 * which every iOS browser uses, repaints the SVG). The art below renders once
 * per game.
 *
 * Positions are in board units (cell pitch = 1). Each layer item is a box of
 * one unit, so `translate(X * 100%, Y * 100%)` moves it X units — no pixel
 * math, and it scales with the board.
 */
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { HOME_COLUMN_LENGTH, TIMINGS, findBlocks, parseCell } from "@ludo/shared";
import type { Seat, Token } from "@ludo/shared";
import type { MovingPath } from "@/features/match/use-game-animation";
import BoardArt from "./BoardArt.vue";
import {
  boardRotation,
  computeBoardFrame,
  computeBoardLayout,
  playerColorEdge,
  playerColorHex,
  rotatePoint,
} from "./board-geometry";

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
  /** The move in progress: the token glides along it in one compositor animation. */
  movingPath?: MovingPath | null;
}>();

const emit = defineEmits<{
  move: [tokenId: string];
}>();

const { t } = useI18n();

const layout = computed(() => computeBoardLayout(props.boardSize));
const frame = computed(() => computeBoardFrame(props.boardSize, layout.value));
const rotation = computed(() => boardRotation(props.boardSize, props.localSeat));
const legalSet = computed(() => new Set(props.legalTokenIds ?? []));

/** Seat colors by seat - 1 (stable between token moves, so BoardArt never re-renders). */
const seatColors = computed(() =>
  Array.from({ length: props.boardSize }, (_, i) => {
    const seat = props.seats?.find((s) => s.index === i + 1);
    return seat ? playerColorHex(seat.color) : "#8a9180";
  }),
);
const seatEdges = computed(() =>
  Array.from({ length: props.boardSize }, (_, i) => {
    const seat = props.seats?.find((s) => s.index === i + 1);
    return seat ? playerColorEdge(seat.color) : "#5d6457";
  }),
);

interface ScreenCell {
  /** Top-left of the one-unit box, in units from the board's top-left corner. */
  x: number;
  y: number;
  /** Screen rotation of the cell's rounded square, in degrees. */
  angle: number;
}

/** Every cell's on-screen box. Depends on board size and rotation only. */
const screenCells = computed(() => {
  const map = new Map<string, ScreenCell>();
  const half = frame.value.half;
  const rot = rotation.value;
  const put = (id: string, x: number, y: number, angle: number) => {
    const p = rotatePoint(x, y, rot);
    map.set(id, { x: p.x + half - 0.5, y: p.y + half - 0.5, angle: angle + rot });
  };
  layout.value.track.forEach((c, i) => put(c.id, c.x, c.y, frame.value.trackAngles[i]!));
  layout.value.homes.forEach((home, i) =>
    home.forEach((c) => put(c.id, c.x, c.y, frame.value.homeAngles[i]!)),
  );
  layout.value.yards.forEach((yard) => yard.forEach((c) => put(c.id, c.x, c.y, 0)));
  return map;
});

const unitPercent = computed(() => 100 / (2 * frame.value.half));

/**
 * Finished tokens (those that reached H/seat/L) share one logical cell. Fan
 * them out across free squares of the home column so they don't stack.
 */
const homeDisplayOverrides = computed(() => {
  const tokens = props.tokens ?? [];
  const occupied = new Map<number, Set<number>>();
  const finished = new Map<number, Token[]>();

  for (const token of tokens) {
    const p = parseCell(token.cell);
    if (p.kind !== "home") continue;
    if (p.index < HOME_COLUMN_LENGTH) {
      let set = occupied.get(p.seat);
      if (!set) occupied.set(p.seat, (set = new Set()));
      set.add(p.index);
    } else {
      let group = finished.get(p.seat);
      if (!group) finished.set(p.seat, (group = []));
      group.push(token);
    }
  }

  const overrides = new Map<string, string>();
  for (const [seat, group] of finished) {
    const taken = occupied.get(seat) ?? new Set<number>();
    let slot = HOME_COLUMN_LENGTH;
    for (const token of group) {
      while (slot > 0 && taken.has(slot)) slot -= 1;
      overrides.set(token.id, `H/${seat}/${slot > 0 ? slot : HOME_COLUMN_LENGTH}`);
      slot -= 1;
    }
  }
  return overrides;
});

function displayCellOf(token: Token): string {
  return homeDisplayOverrides.value.get(token.id) ?? token.cell;
}

/**
 * Settled tokens per display cell. The animating token is left out: mid-move it
 * hops across cells (some held by opponents), and counting it there would
 * flash a stack badge and nudge the resting tokens.
 */
const settledGroups = computed(() => {
  const groups = new Map<string, Token[]>();
  for (const token of props.tokens ?? []) {
    if (token.id === props.animatingTokenId) continue;
    const cell = displayCellOf(token);
    let group = groups.get(cell);
    if (!group) groups.set(cell, (group = []));
    group.push(token);
  }
  return groups;
});

const reducedMotion =
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The token being moved is pinned to its destination while it glides: the
 * glide itself is one Web Animation over the whole path (below), so the
 * per-hop state updates change nothing in the DOM — no style, layout or paint
 * work per hop, and the compositor runs the motion from start to end.
 */
const pinnedMove = computed(() => {
  const move = props.movingPath;
  if (!move || move.tokenId !== props.animatingTokenId || reducedMotion) return null;
  return move;
});

/** Stack offset: each extra token on a cell sits slightly higher, so all show. */
const STACK_LIFT = 0.09;

const tokenViews = computed(() =>
  (props.tokens ?? []).map((token) => {
    const pinned = pinnedMove.value?.tokenId === token.id;
    const cell = pinned ? pinnedMove.value!.path.at(-1)! : displayCellOf(token);
    const box = screenCells.value.get(cell) ?? { x: 0, y: 0, angle: 0 };
    const group = settledGroups.value.get(cell);
    const stackIndex = group ? Math.max(0, group.indexOf(token)) : 0;
    const legal = legalSet.value.has(token.id);
    const animating = token.id === props.animatingTokenId;
    return {
      id: token.id,
      cell,
      legal,
      gliding: pinned,
      label: legal ? t("match.moveToken", { color: t(`colors.${token.color}`) }) : undefined,
      style: {
        transform: `translate(${box.x * 100}%, ${(box.y - stackIndex * STACK_LIFT) * 100}%)`,
        zIndex: animating ? 3 : legal ? 2 : 1,
        "--c": playerColorHex(token.color),
        "--e": playerColorEdge(token.color),
      },
    };
  }),
);

/** Stack badges: cells holding 2+ settled tokens. */
const stackBadges = computed(() =>
  [...settledGroups.value]
    .filter(([cell, group]) => group.length >= 2 && cell !== props.hiddenStackBadgeCellId)
    .map(([cell, group]) => {
      const box = screenCells.value.get(cell) ?? { x: 0, y: 0, angle: 0 };
      return {
        cell,
        count: group.length,
        style: { transform: `translate(${(box.x + 0.34) * 100}%, ${(box.y - 0.38) * 100}%)` },
      };
    }),
);

/** Wall frames: track cells held by 2+ settled tokens of one color. */
const walls = computed(() => {
  if (!props.tokens) return [];
  const settled = props.tokens.filter((token) => token.id !== props.animatingTokenId);
  return [...findBlocks(settled)].map(([cell, color]) => {
    const box = screenCells.value.get(cell) ?? { x: 0, y: 0, angle: 0 };
    return {
      cell,
      style: {
        transform: `translate(${box.x * 100}%, ${box.y * 100}%) rotate(${box.angle}deg)`,
        "--c": playerColorHex(color),
      },
    };
  });
});

const ghosts = computed(() =>
  (props.ghostCells ?? []).map((cell) => {
    const box = screenCells.value.get(cell) ?? { x: 0, y: 0, angle: 0 };
    return {
      cell,
      style: {
        transform: `translate(${box.x * 100}%, ${box.y * 100}%) rotate(${box.angle}deg)`,
        "--c": props.ghostColor ?? "currentColor",
      },
    };
  }),
);

/** Token elements by id, for the path glide. */
const tokenEls = new Map<string, HTMLElement>();
function setTokenEl(id: string, el: unknown) {
  if (el instanceof HTMLElement) tokenEls.set(id, el);
  else tokenEls.delete(id);
}

const boxTransform = (cell: string) => {
  const box = screenCells.value.get(cell) ?? { x: 0, y: 0 };
  return `translate(${box.x * 100}%, ${box.y * 100}%)`;
};

/** The running glide, so a new move or an unmount can stop it. */
const glide = ref<Animation | null>(null);

watch(
  () => pinnedMove.value?.nonce,
  () => {
    glide.value?.cancel();
    glide.value = null;
    const move = pinnedMove.value;
    const el = move && tokenEls.get(move.tokenId);
    if (!move || !el || typeof el.animate !== "function") return;
    // Start cell, then every cell on the path; one TIMINGS.tokenStep per hop,
    // linear, so it matches the hop timers and their step sounds exactly.
    const cells = [move.from, ...move.path];
    glide.value = el.animate(
      cells.map((cell) => ({ transform: boxTransform(cell) })),
      {
        duration: move.path.length * TIMINGS.tokenStep,
        delay: move.delay,
        easing: "linear",
        fill: "backwards",
      },
    );
  },
  { flush: "post" },
);

function onTokenClick(id: string) {
  if (legalSet.value.has(id)) emit("move", id);
}
</script>

<template>
  <div
    class="board"
    :class="frame.panel === 'square' ? 'board--square' : 'board--circle'"
    :style="{ '--unit': `${unitPercent}%`, '--token-step-ms': `${TIMINGS.tokenStep}ms` }"
  >
    <BoardArt
      :board-size="boardSize"
      :seat-colors="seatColors"
      :seat-edges="seatEdges"
      :rotation="rotation"
    />

    <div class="board-layer">
      <div v-if="$slots.center" class="board-center"><slot name="center" /></div>

      <span v-for="g in ghosts" :key="`ghost-${g.cell}`" class="cell-mark" :style="g.style">
        <svg viewBox="-0.5 -0.5 1 1" aria-hidden="true">
          <rect
            x="-0.49"
            y="-0.49"
            width="0.98"
            height="0.98"
            rx="0.32"
            fill="none"
            stroke="var(--c)"
            stroke-width="0.055"
            stroke-dasharray="0.11 0.09"
          />
          <circle r="0.09" fill="var(--c)" />
        </svg>
      </span>

      <span v-for="w in walls" :key="`wall-${w.cell}`" class="cell-mark" :style="w.style">
        <svg viewBox="-0.5 -0.5 1 1" aria-hidden="true">
          <rect
            x="-0.47"
            y="-0.47"
            width="0.94"
            height="0.94"
            rx="0.3"
            fill="none"
            stroke="var(--c)"
            stroke-width="0.1"
          />
        </svg>
      </span>

      <button
        v-for="tv in tokenViews"
        :key="tv.id"
        type="button"
        :ref="(el) => setTokenEl(tv.id, el)"
        class="token"
        :class="[tv.legal && 'token--legal', tv.gliding && 'token--gliding']"
        :style="tv.style"
        :data-token="tv.id"
        :data-cell="tv.cell"
        :tabindex="tv.legal ? 0 : -1"
        :aria-hidden="tv.legal ? undefined : 'true'"
        :aria-label="tv.legal ? tv.label : undefined"
        @click="onTokenClick(tv.id)"
      >
        <span v-if="tv.legal" class="token-halo" />
        <span class="token-disc" />
      </button>

      <span
        v-for="b in stackBadges"
        :key="`badge-${b.cell}`"
        class="cell-mark stack-badge"
        :style="b.style"
        :data-stack-count="b.count"
      >
        <svg viewBox="-0.5 -0.5 1 1" aria-hidden="true">
          <rect
            x="-0.23"
            y="-0.19"
            width="0.46"
            height="0.38"
            rx="0.19"
            fill="var(--board-badge)"
            stroke="var(--board-panel-solid)"
            stroke-width="0.05"
          />
          <text
            y="0.1"
            text-anchor="middle"
            font-size="0.28"
            font-weight="700"
            fill="var(--board-badge-ink)"
          >
            {{ b.count }}
          </text>
        </svg>
      </span>
    </div>
  </div>
</template>

<style scoped>
.board {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  contain: layout paint;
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

.board-layer {
  position: absolute;
  inset: 0;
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

/* Every layer item is a one-unit box placed with a transform. */
.cell-mark,
.token {
  position: absolute;
  left: 0;
  top: 0;
  width: var(--unit);
  height: var(--unit);
}

.cell-mark {
  pointer-events: none;
}

.cell-mark svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.stack-badge {
  z-index: 4;
}

.stack-badge text {
  font-variant-numeric: tabular-nums;
  font-family: var(--font-sans);
}

/*
 * Tokens. A glide (Web Animation) or a short transition promotes the token to
 * its own compositor layer only while it runs; there are no permanent layers,
 * because every extra layer makes each frame's layer-tree update slower.
 * Transition duration = TIMINGS.tokenStep, linear, like the path glide.
 */
.token {
  padding: 0;
  border: 0;
  background: none;
  pointer-events: none;
  transition: transform var(--token-step-ms) linear;
  -webkit-tap-highlight-color: transparent;
}

/* Contact shadow, then the disc: color, darker rim, white inner ring. */
.token::before,
.token-disc {
  content: "";
  position: absolute;
  inset: 17%;
  border-radius: 50%;
}

.token::before {
  background: var(--board-token-shadow);
  transform: translateY(10%);
}

.token-disc {
  background: radial-gradient(
    closest-side,
    var(--c) 52%,
    rgba(255, 255, 255, 0.88) 54% 66%,
    var(--c) 68% 88%,
    var(--e) 90% 99%,
    transparent 100%
  );
}

/* Moved by its path animation; no transition underneath it. */
.token--gliding {
  transition: none;
}

.token--legal {
  pointer-events: auto;
  cursor: pointer;
}

/* Lifted a little, with a longer shadow. Static: painted once. */
.token--legal .token-disc {
  transform: translateY(-5%);
}
.token--legal::before {
  transform: translateY(18%);
}

/* A larger, invisible hit area (about 44 px on a phone). */
.token--legal::after {
  content: "";
  position: absolute;
  inset: -40%;
  border-radius: 50%;
}

.token:focus-visible {
  outline: none;
}
.token:focus-visible .token-halo {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

/* Halo: tint, color ring, white outer ring. It breathes (opacity only, its own
   layer) for a moment, then holds still — no endless loop. */
.token-halo {
  position: absolute;
  inset: -10%;
  /* Static: a breathing loop would make the GPU draw every frame while the
     player thinks. The halo, ring and lift are clear enough on their own. */
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--c) 20%, transparent) 0 80%,
    var(--c) 81% 92%,
    color-mix(in srgb, var(--c) 20%, transparent) 93% 95%,
    rgba(255, 255, 255, 0.9) 96% 99%,
    transparent 100%
  );
}

@media (prefers-reduced-motion: reduce) {
  .token {
    transition: none;
  }
}
</style>
