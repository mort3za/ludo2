<script setup lang="ts">
/**
 * The static board: porcelain panel, path ribbon, cells, home columns, yard
 * nests and the center rosette. It depends only on the board size, the seat
 * colors and the rotation, so it renders once per game and never during a
 * move. Tokens, walls and badges live in a separate HTML layer above it
 * (see BoardView), so a token glide never repaints this SVG.
 */
import { computed } from "vue";
import { CELLS_PER_ARM } from "@ludo/shared";
import { computeBoardFrame, computeBoardLayout } from "./board-geometry";

const props = defineProps<{
  boardSize: number;
  /** Base color per seat, index = seat - 1. */
  seatColors: string[];
  /** Edge (rim) color per seat, index = seat - 1. */
  seatEdges: string[];
  /** Whole-board rotation in degrees (viewer's arm at the bottom). */
  rotation: number;
}>();

/** 5-point star, outer radius 10, centered on the origin. */
const STAR_PATH =
  "M0,-10 L2.351,-3.236 L9.511,-3.09 L3.804,1.236 L5.878,8.09 L0,4 L-5.878,8.09 L-3.804,1.236 L-9.511,-3.09 L-2.351,-3.236 Z";
const CELL = 0.86;
const CELL_RADIUS = 0.26;
const HOME_OPACITY = [0.3, 0.46, 0.64, 0.84];

const layout = computed(() => computeBoardLayout(props.boardSize));
const frame = computed(() => computeBoardFrame(props.boardSize, layout.value));

const color = (seat: number) => props.seatColors[seat - 1] ?? "#8a9180";
const edge = (seat: number) => props.seatEdges[seat - 1] ?? "#5d6457";

/** Track index (0-based) → seat whose start square it is. */
const startSeatByIndex = computed(() => {
  const map = new Map<number, number>();
  for (let seat = 1; seat <= props.boardSize; seat++) map.set((seat - 1) * CELLS_PER_ARM, seat);
  return map;
});

/** Track index (0-based) of each seat's entry square, by seat - 1. */
const entryIndexBySeat = computed(() => {
  const len = props.boardSize * CELLS_PER_ARM;
  return Array.from({ length: props.boardSize }, (_, i) => (i * CELLS_PER_ARM + len - 1) % len);
});

/** Track index (0-based) → seat whose entry square it is. */
const entrySeatByIndex = computed(
  () => new Map(entryIndexBySeat.value.map((index, i) => [index, i + 1])),
);

const ribbonPoints = computed(() => layout.value.track.map((c) => `${c.x},${c.y}`).join(" "));

/** Ribbon spur from each entry square into its home column. */
const ribbonSpurs = computed(() =>
  layout.value.homes.map((home, i) => {
    const entry = layout.value.track[entryIndexBySeat.value[i]!]!;
    const inner = home[home.length - 1]!;
    return { x1: entry.x, y1: entry.y, x2: inner.x, y2: inner.y };
  }),
);

const cellTransform = (x: number, y: number, angle: number) =>
  `translate(${x} ${y}) rotate(${angle})`;
</script>

<template>
  <svg
    :viewBox="frame.viewBox"
    class="board-art"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
  >
    <!-- Panel (does not rotate: the square stays upright, the circle does not care). -->
    <template v-if="frame.panel === 'square'">
      <rect
        :x="-frame.half"
        :y="-frame.half"
        :width="frame.half * 2"
        :height="frame.half * 2"
        rx="1.5"
        fill="var(--board-panel)"
      />
      <rect
        :x="-frame.half + 0.06"
        :y="-frame.half + 0.06"
        :width="frame.half * 2 - 0.12"
        :height="frame.half * 2 - 0.12"
        rx="1.44"
        fill="none"
        stroke="var(--board-rim)"
        stroke-width="0.06"
      />
    </template>
    <template v-else>
      <circle :r="frame.half" fill="var(--board-panel)" />
      <circle :r="frame.half - 0.06" fill="none" stroke="var(--board-rim)" stroke-width="0.06" />
    </template>

    <g :transform="`rotate(${rotation})`">
      <!-- Path ribbon behind the track and into each home column. -->
      <polygon
        :points="ribbonPoints"
        fill="none"
        stroke="var(--board-ribbon)"
        stroke-width="1.1"
        stroke-linejoin="round"
      />
      <line
        v-for="(s, i) in ribbonSpurs"
        :key="`spur-${i}`"
        v-bind="s"
        stroke="var(--board-ribbon)"
        stroke-width="1.1"
        stroke-linecap="round"
      />

      <!-- Yard nests with four sockets. -->
      <g v-for="(nest, i) in frame.nests" :key="`nest-${i}`">
        <rect
          :x="-nest.side / 2"
          :y="-nest.side / 2"
          :width="nest.side"
          :height="nest.side"
          :rx="nest.side * 0.3"
          :transform="cellTransform(nest.cx, nest.cy, nest.angle)"
          :fill="color(i + 1)"
          style="fill-opacity: var(--board-nest-opacity)"
          :stroke="color(i + 1)"
          stroke-opacity="0.28"
          stroke-width="0.04"
        />
        <circle
          v-for="slot in layout.yards[i]"
          :key="slot.id"
          :cx="slot.x"
          :cy="slot.y"
          :r="frame.socketRadius"
          fill="var(--board-socket)"
          :stroke="color(i + 1)"
          stroke-opacity="0.35"
          stroke-width="0.035"
        />
      </g>

      <!-- Center rosette: one leaf per seat, pointing to its home column. -->
      <circle :r="frame.centerRadius" fill="var(--board-center)" />
      <g v-for="(leaf, i) in frame.leaves" :key="`leaf-${i}`" :transform="`rotate(${leaf.angle})`">
        <path
          :d="`M0,-0.18 Q${leaf.width},${-leaf.length * 0.5} 0,${-leaf.length} Q${-leaf.width},${-leaf.length * 0.5} 0,-0.18 Z`"
          :fill="color(i + 1)"
          fill-opacity="0.92"
        />
        <path
          :d="`M0,${-leaf.length * 0.25} L0,${-leaf.length * 0.8}`"
          stroke="#fff"
          stroke-opacity="0.55"
          stroke-width="0.04"
          stroke-linecap="round"
        />
      </g>
      <circle
        r="0.3"
        fill="var(--board-cell)"
        stroke="var(--board-cell-edge)"
        stroke-width="0.03"
      />

      <!-- Track cells, start squares (star) and entry chevrons. -->
      <g v-for="(cell, i) in layout.track" :key="cell.id">
        <rect
          :x="-CELL / 2"
          :y="-CELL / 2"
          :width="CELL"
          :height="CELL"
          :rx="CELL_RADIUS"
          :transform="cellTransform(cell.x, cell.y, frame.trackAngles[i]!)"
          :fill="startSeatByIndex.has(i) ? color(startSeatByIndex.get(i)!) : 'var(--board-cell)'"
          :stroke="
            startSeatByIndex.has(i) ? edge(startSeatByIndex.get(i)!) : 'var(--board-cell-edge)'
          "
          :stroke-opacity="startSeatByIndex.has(i) ? 0.35 : 1"
          stroke-width="0.03"
        />
        <path
          v-if="startSeatByIndex.has(i)"
          :d="STAR_PATH"
          fill="#fff"
          :transform="`translate(${cell.x} ${cell.y}) rotate(${-rotation}) scale(0.026)`"
        />
        <path
          v-if="entrySeatByIndex.has(i)"
          d="M-0.1,-0.17 L0.08,0 L-0.1,0.17"
          :transform="
            cellTransform(cell.x, cell.y, frame.entryAngles[entrySeatByIndex.get(i)! - 1]!)
          "
          fill="none"
          :stroke="color(entrySeatByIndex.get(i)!)"
          stroke-width="0.07"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </g>

      <!-- Home columns, stronger toward the center. -->
      <g v-for="(home, i) in layout.homes" :key="`home-${i}`">
        <rect
          v-for="(cell, j) in home"
          :key="cell.id"
          :x="-CELL / 2"
          :y="-CELL / 2"
          :width="CELL"
          :height="CELL"
          :rx="CELL_RADIUS"
          :transform="cellTransform(cell.x, cell.y, frame.homeAngles[i]!)"
          :fill="color(i + 1)"
          :fill-opacity="HOME_OPACITY[j]"
          :stroke="color(i + 1)"
          stroke-opacity="0.5"
          stroke-width="0.03"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.board-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
