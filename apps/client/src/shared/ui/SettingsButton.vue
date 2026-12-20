<script setup lang="ts">
/**
 * Gear button that opens the Settings popover: sound on/off and the sound
 * style (pack). Choosing a pack saves it and plays a short sample of it.
 */
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useSound, type SoundPack } from "@/shared/lib/use-sound";
import { shortcutsGuideOpen } from "@/shared/lib/use-shortcuts";

const { t } = useI18n();
const { muted, toggleMuted, pack, packs, setPack } = useSound();

const popover = ref<HTMLElement | null>(null);

/** i18n key per pack id (keys stay camelCase). */
const PACK_KEY: Record<SoundPack, string> = {
  cinematic: "cinematic",
  "warm-cozy": "warmCozy",
  playful: "playful",
  garden: "garden",
};

function open() {
  popover.value?.showPopover();
}

/** Swap the popover for the shortcuts guide (a modal; the two never show together). */
function openShortcuts() {
  popover.value?.hidePopover();
  shortcutsGuideOpen.value = true;
}
</script>

<template>
  <button
    type="button"
    class="settings-trigger d-btn d-btn--icon"
    :aria-label="t('settings.title')"
    :title="t('settings.title')"
    data-testid="settings-btn"
    @click="open"
  >
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
      />
    </svg>
  </button>

  <div
    ref="popover"
    popover="auto"
    class="settings-popover glass-strong"
    data-testid="settings-panel"
  >
    <h2 class="text-title">{{ t("settings.title") }}</h2>

    <label class="settings-row">
      <span class="text-body font-[620]">{{ t("settings.sound") }}</span>
      <input
        type="checkbox"
        role="switch"
        class="switch"
        :checked="!muted"
        data-testid="settings-sound-toggle"
        @change="toggleMuted"
      />
    </label>

    <fieldset class="mt-3">
      <legend class="label-caps pb-2">{{ t("settings.soundPack") }}</legend>
      <label
        v-for="p in packs"
        :key="p"
        class="pack"
        :class="pack === p && 'pack--on'"
        :data-testid="`sound-pack-${p}`"
      >
        <input
          type="radio"
          name="sound-pack"
          class="sr-only"
          :value="p"
          :checked="pack === p"
          @change="setPack(p)"
        />
        <span class="pack-dot" aria-hidden="true" />
        <span class="min-w-0">
          <span class="block text-body-sm font-[620]">{{
            t(`settings.packs.${PACK_KEY[p]}.name`)
          }}</span>
          <span class="block text-caption text-text-muted">{{
            t(`settings.packs.${PACK_KEY[p]}.hint`)
          }}</span>
        </span>
      </label>
    </fieldset>

    <!-- Keyboards only: on a touch screen there is nothing to press. -->
    <button
      type="button"
      class="shortcuts-row"
      data-testid="settings-shortcuts"
      @click="openShortcuts"
    >
      <span class="text-body-sm font-[620]">{{ t("shortcuts.title") }}</span>
      <span class="flex items-center gap-1 text-caption text-text-faint" dir="ltr">
        <kbd>Shift</kbd>+<kbd>/</kbd>
      </span>
    </button>
  </div>
</template>

<style scoped>
.settings-trigger {
  anchor-name: --settings-anchor;
}

/* Anchored under the gear, opening toward the inline start; it grows out of
   the trigger, transform and opacity only. */
.settings-popover {
  position: fixed;
  position-anchor: --settings-anchor;
  position-area: block-end span-inline-start;
  margin: 0;
  margin-block-start: 0.5rem;
  width: 19rem;
  max-width: calc(100vw - 24px);
  padding: 16px;
  border-radius: var(--radius-card);
  color: var(--color-text-primary);
  transform-origin: top right;
  transition:
    opacity 180ms var(--ease-out),
    transform 180ms var(--ease-out),
    display 180ms allow-discrete,
    overlay 180ms allow-discrete;
}
.settings-popover:dir(rtl) {
  transform-origin: top left;
}
.settings-popover:not(:popover-open) {
  opacity: 0;
  transform: scale(0.96);
}
@starting-style {
  .settings-popover:popover-open {
    opacity: 0;
    transform: scale(0.96);
  }
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  cursor: pointer;
}

fieldset {
  border: 0;
  padding: 0;
  min-width: 0;
}

.pack {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 10px;
  border-radius: var(--radius-field);
  cursor: pointer;
  transition: background-color 150ms ease;
}
.pack--on {
  background: var(--color-accent-soft);
}
.pack:focus-within {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.shortcuts-row {
  display: none;
}
@media (hover: hover) and (pointer: fine) {
  .shortcuts-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    margin-top: 8px;
    padding: 0 10px;
    border-radius: var(--radius-field);
    text-align: start;
    cursor: pointer;
    transition: background-color 150ms ease;
  }
  .shortcuts-row:hover {
    background: var(--color-fill);
  }
}
.shortcuts-row:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.pack-dot {
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 50%;
  border: 2px solid var(--color-border);
}
.pack--on .pack-dot {
  border: 5px solid var(--color-accent);
}
</style>
