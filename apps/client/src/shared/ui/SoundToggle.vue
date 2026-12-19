<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useSound } from "@/shared/lib/use-sound";

const { t } = useI18n();
const { muted, toggleMuted } = useSound();
</script>

<template>
  <button
    type="button"
    class="d-btn d-btn--icon"
    :aria-label="t('nav.toggleSound')"
    :aria-pressed="!muted"
    :title="t('nav.toggleSound')"
    @click="toggleMuted"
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
      <path d="M4 9.5h3l4.5-3.5v12L7 14.5H4z" />
      <template v-if="!muted">
        <path d="M15.5 9.2a4 4 0 010 5.6" />
        <path d="M18.2 6.6a7.6 7.6 0 010 10.8" />
      </template>
      <template v-else>
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      </template>
    </svg>
  </button>
</template>
