<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { usePlayerName, PLAYER_NAME_MAX } from "@/shared/lib/use-player-name";
import DInput from "./DInput.vue";

const { t } = useI18n();
const { playerName, setName } = usePlayerName();
const initial = computed(() => playerName.value.trim().charAt(0).toUpperCase() || "?");

const popover = ref<HTMLElement | null>(null);
const draft = ref("");
const showError = ref(false);

function open() {
  draft.value = playerName.value;
  showError.value = false;
  popover.value?.showPopover();
}

function close() {
  popover.value?.hidePopover();
}

function save() {
  if (!setName(draft.value)) {
    showError.value = true;
    return;
  }
  close();
}
</script>

<template>
  <button
    type="button"
    class="name-chip glass"
    :title="t('playerName.edit')"
    :aria-label="t('playerName.edit')"
    data-testid="player-name-btn"
    @click="open"
  >
    <span class="name-avatar" aria-hidden="true">{{ initial }}</span>
    <span class="truncate" dir="auto">{{ playerName }}</span>
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="shrink-0 text-text-muted"
    >
      <path d="M5 19l1-4L15.5 5.5l3 3L9 18z" />
      <path d="M13.5 7.5l3 3" />
    </svg>
  </button>

  <div ref="popover" popover="auto" class="name-popover glass-strong">
    <form class="flex flex-col gap-3" @submit.prevent="save">
      <h2 class="text-title">{{ t("playerName.title") }}</h2>
      <DInput
        v-model="draft"
        :placeholder="t('playerName.placeholder')"
        :maxlength="PLAYER_NAME_MAX"
        autofocus
        data-testid="player-name-input"
      />
      <p v-if="showError" class="text-caption text-danger">
        {{ t("playerName.errorLength") }}
      </p>
      <div class="flex justify-end gap-2 mt-1">
        <button type="button" class="d-btn d-btn--quiet" @click="close">
          {{ t("playerName.cancel") }}
        </button>
        <button type="submit" class="d-btn d-btn--primary" data-testid="player-name-save">
          {{ t("playerName.save") }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.name-chip {
  anchor-name: --player-name-anchor;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 44px;
  max-width: 10rem;
  padding-inline: 5px 14px;
  border-radius: var(--radius-pill);
  font-size: var(--text-body-sm);
  font-weight: 620;
  color: var(--color-text-primary);
  cursor: pointer;
  transition: transform 160ms var(--ease-out);
}
.name-chip:active {
  transform: scale(0.97);
}
.name-chip:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.name-avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-size: 14px;
  font-weight: 680;
}

/* Anchored under the trigger, opening toward the inline start; it grows out of
   the trigger (origin-aware), transform and opacity only. */
.name-popover {
  position: fixed;
  position-anchor: --player-name-anchor;
  position-area: block-end span-inline-end;
  margin: 0;
  margin-block-start: 0.5rem;
  width: 18rem;
  max-width: calc(100vw - 24px);
  padding: 16px;
  border-radius: var(--radius-card);
  color: var(--color-text-primary);
  transform-origin: top left;
  transition:
    opacity 180ms var(--ease-out),
    transform 180ms var(--ease-out),
    display 180ms allow-discrete,
    overlay 180ms allow-discrete;
}
.name-popover:not(:popover-open) {
  opacity: 0;
  transform: scale(0.96);
}
@starting-style {
  .name-popover:popover-open {
    opacity: 0;
    transform: scale(0.96);
  }
}
</style>
