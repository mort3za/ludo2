<script setup lang="ts">
/**
 * The keyboard shortcuts guide (Shift + /, or the row in Settings), and the
 * shortcuts that work on every page: M for sound, T for the theme. The match
 * and room pages add their own (see MatchPage.vue, RoomPage.vue); this list
 * names them all, so keep them in step.
 */
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useShortcuts, shortcutsGuideOpen } from "@/shared/lib/use-shortcuts";
import { useSound } from "@/shared/lib/use-sound";
import { useTheme } from "@/shared/lib/use-theme";

const { t } = useI18n();
const { toggleMuted } = useSound();
const { cycleTheme } = useTheme();

const dialog = ref<HTMLDialogElement | null>(null);

/** `shortcutsGuideOpen` is the switch: Shift + / and Settings set it, the dialog follows. */
watch(
  shortcutsGuideOpen,
  (open) => {
    if (open && !dialog.value?.open) dialog.value?.showModal();
    if (!open && dialog.value?.open) dialog.value.close();
  },
  { flush: "sync" },
);

useShortcuts(
  { "?": () => void (shortcutsGuideOpen.value = !shortcutsGuideOpen.value) },
  { whileGuideOpen: true },
);
useShortcuts({ KeyM: toggleMuted, KeyT: cycleTheme });

/** Esc, the close button and Shift + / all end in the dialog's `close` event. */
function onClose() {
  shortcutsGuideOpen.value = false;
}

/** A click on the backdrop lands on the dialog itself, outside its content. */
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close();
}

/** Each row: its keys (one inner array per alternative, its keys pressed together) and its action. */
const groups = [
  {
    title: "shortcuts.general",
    rows: [
      { keys: [["Shift", "/"]], label: "shortcuts.showGuide" },
      { keys: [["M"]], label: "shortcuts.toggleSound" },
      { keys: [["T"]], label: "shortcuts.changeTheme" },
      { keys: [["shortcuts.keys.esc"]], label: "shortcuts.closeGuide" },
    ],
  },
  {
    title: "shortcuts.match",
    rows: [
      { keys: [["shortcuts.keys.space"]], label: "shortcuts.roll" },
      { keys: [["←"], ["→"]], label: "shortcuts.chooseToken" },
      {
        keys: [["shortcuts.keys.enter"], ["shortcuts.keys.space"]],
        label: "shortcuts.moveToken",
      },
    ],
  },
  {
    title: "shortcuts.room",
    rows: [
      { keys: [["R"]], label: "shortcuts.toggleReady" },
      { keys: [["C"]], label: "shortcuts.copyLink" },
      { keys: [["B"]], label: "shortcuts.addBot" },
      { keys: [["S"]], label: "shortcuts.startGame" },
    ],
  },
];

/** Key names that read as words are translated; letters and symbols are not. */
function keyName(key: string): string {
  return key.startsWith("shortcuts.") ? t(key) : key;
}
</script>

<template>
  <dialog
    ref="dialog"
    class="guide glass-strong"
    aria-labelledby="shortcuts-title"
    data-testid="shortcuts-guide"
    @close="onClose"
    @click="onClick"
  >
    <header class="flex items-center justify-between gap-3">
      <h2 id="shortcuts-title" class="text-title">
        {{ t("shortcuts.title") }}
      </h2>
      <button
        type="button"
        class="d-btn d-btn--icon"
        :aria-label="t('shortcuts.close')"
        :title="t('shortcuts.close')"
        @click="dialog?.close()"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
        </svg>
      </button>
    </header>

    <section v-for="group in groups" :key="group.title" class="mt-4">
      <h3 class="label-caps pb-2">{{ t(group.title) }}</h3>
      <dl>
        <div v-for="row in group.rows" :key="row.label" class="row">
          <dt class="text-body-sm">{{ t(row.label) }}</dt>
          <dd class="keys" dir="ltr">
            <template v-for="(combo, i) in row.keys" :key="i">
              <span v-if="i > 0" class="text-caption text-text-faint">/</span>
              <template v-for="(key, j) in combo" :key="key">
                <span v-if="j > 0" class="text-caption text-text-faint">+</span>
                <kbd>{{ keyName(key) }}</kbd>
              </template>
            </template>
          </dd>
        </div>
      </dl>
    </section>
  </dialog>
</template>

<style scoped>
/* Centered, it grows in like the popovers: transform and opacity only. */
.guide {
  margin: auto;
  width: 24rem;
  max-width: calc(100vw - 24px);
  max-height: calc(100dvh - 24px);
  overflow-y: auto;
  padding: 20px;
  border-radius: var(--radius-sheet);
  color: var(--color-text-primary);
  transition:
    opacity 180ms var(--ease-out),
    transform 180ms var(--ease-out),
    display 180ms allow-discrete,
    overlay 180ms allow-discrete;
}
.guide:not([open]) {
  opacity: 0;
  transform: scale(0.96);
}
@starting-style {
  .guide[open] {
    opacity: 0;
    transform: scale(0.96);
  }
}
/* A plain dim, no blur (no backdrop-filter, see ui.md). */
.guide::backdrop {
  background: rgb(0 0 0 / 0.3);
}
@media (prefers-reduced-motion: reduce) {
  .guide {
    transition: none;
  }
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  border-top: 1px solid var(--color-border);
}

.keys {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
</style>
