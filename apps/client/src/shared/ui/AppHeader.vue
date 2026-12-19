<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import LocaleSelect from "./LocaleSelect.vue";
import PlayerNameButton from "./PlayerNameButton.vue";
import SettingsButton from "./SettingsButton.vue";
import ThemeSelect from "./ThemeSelect.vue";

const { t } = useI18n();
const route = useRoute();
/** Home and the match screen draw their own top bar. */
const visible = computed(() => route.name !== "home" && route.name !== "match");
</script>

<template>
  <header v-if="visible" class="app-header">
    <router-link
      to="/"
      class="d-btn d-btn--icon"
      :aria-label="t('nav.home')"
      :title="t('nav.home')"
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
        class="rtl:-scale-x-100"
      >
        <path d="M14.5 18l-6-6 6-6" />
      </svg>
    </router-link>

    <div class="ms-auto flex items-center gap-2">
      <PlayerNameButton />
      <LocaleSelect />
      <ThemeSelect />
      <SettingsButton />
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: max(12px, env(safe-area-inset-top)) 12px 0;
}
</style>
