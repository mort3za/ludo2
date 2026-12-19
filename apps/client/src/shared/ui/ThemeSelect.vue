<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useTheme } from "@/shared/lib/use-theme";

const { t } = useI18n();
const { theme, availableThemes, setTheme } = useTheme();

/** Cycle system → light → dark → system on each click. */
function cycleTheme(): void {
  const i = availableThemes.indexOf(theme.value);
  setTheme(availableThemes[(i + 1) % availableThemes.length]!);
}

const label = computed(() => `${t("nav.theme")}: ${t(`nav.themes.${theme.value}`)}`);
</script>

<template>
  <button
    type="button"
    class="d-btn d-btn--icon"
    :aria-label="label"
    :title="label"
    @click="cycleTheme"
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
      <!-- System: half-filled circle -->
      <template v-if="theme === 'system'">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4a8 8 0 010 16z" fill="currentColor" stroke="none" />
      </template>
      <!-- Light: sun -->
      <template v-else-if="theme === 'light'">
        <circle cx="12" cy="12" r="3.8" />
        <path
          d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"
        />
      </template>
      <!-- Dark: moon -->
      <path v-else d="M19.5 14.6A7.8 7.8 0 019.4 4.5a7.8 7.8 0 1010.1 10.1z" />
    </svg>
  </button>
</template>
