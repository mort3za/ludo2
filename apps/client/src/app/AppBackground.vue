<script setup lang="ts">
/**
 * Drawn full-screen landscape: hazy sky, a soft sun (moon in dark), four hill
 * layers and rows of round trees. Pure SVG, no image downloads; the colors are
 * CSS variables, so the theme flip only repaints it once.
 *
 * It sits on its own compositor layer (`translateZ(0)` + `contain`), so nothing
 * that happens in the page above — token glides, timers — ever repaints it.
 */

interface Tree {
  cx: number;
  cy: number;
  r: number;
}

/** A deterministic row of trees along a hill crest (no randomness → stable SSR/tests). */
function treeRow(y: number, count: number, radius: number, seed: number): Tree[] {
  const trees: Tree[] = [];
  for (let i = 0; i < count; i++) {
    const x = ((i * 137 + seed * 61) % 1000) + ((i * 29) % 13);
    const r = radius * (0.7 + ((i * 53 + seed) % 10) / 22);
    trees.push({ cx: x, cy: y - r * 0.6 + ((i * 17) % 9), r });
  }
  return trees;
}

const ROWS = [
  { fill: "var(--hill-1)", trees: treeRow(560, 22, 22, 3) },
  { fill: "var(--hill-2)", trees: treeRow(640, 16, 30, 7) },
  { fill: "var(--hill-3)", trees: treeRow(740, 12, 40, 11) },
];
</script>

<template>
  <div class="app-bg" aria-hidden="true">
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="bg-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--sky-1)" />
          <stop offset="0.7" stop-color="var(--sky-2)" />
        </linearGradient>
        <radialGradient id="bg-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="var(--sun)" style="stop-opacity: var(--sun-glow)" />
          <stop offset="1" stop-color="var(--sun)" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="bg-mist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--sky-2)" stop-opacity="0" />
          <stop offset="1" stop-color="var(--sky-2)" stop-opacity="0.65" />
        </linearGradient>
      </defs>
      <rect width="1000" height="1000" fill="url(#bg-sky)" />
      <circle cx="640" cy="150" r="240" fill="url(#bg-sun)" />
      <circle cx="640" cy="150" r="30" fill="var(--sun)" style="opacity: var(--sun-disc)" />

      <circle v-for="(t, i) in ROWS[0]!.trees" :key="`a${i}`" v-bind="t" :fill="ROWS[0]!.fill" />
      <path
        d="M0 560 C160 520 300 540 430 515 C560 490 700 530 840 505 C920 492 970 500 1000 508 V1000 H0Z"
        fill="var(--hill-1)"
      />
      <circle v-for="(t, i) in ROWS[1]!.trees" :key="`b${i}`" v-bind="t" :fill="ROWS[1]!.fill" />
      <path
        d="M0 640 C140 600 260 625 400 610 C560 592 650 640 800 620 C900 607 960 612 1000 620 V1000 H0Z"
        fill="var(--hill-2)"
      />
      <rect y="560" width="1000" height="200" fill="url(#bg-mist)" />
      <circle v-for="(t, i) in ROWS[2]!.trees" :key="`c${i}`" v-bind="t" :fill="ROWS[2]!.fill" />
      <path
        d="M0 745 C120 712 250 728 380 722 C520 716 640 760 780 742 C880 729 950 732 1000 740 V1000 H0Z"
        fill="var(--hill-3)"
      />
      <path
        d="M0 860 C160 830 320 850 480 842 C640 834 780 870 1000 850 V1000 H0Z"
        fill="var(--hill-4)"
      />
    </svg>
  </div>
</template>

<style scoped>
.app-bg {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  contain: strict;
  transform: translateZ(0);
}

.app-bg svg {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
