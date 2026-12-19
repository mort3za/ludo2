<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { type LocaleCode } from "@/shared/i18n";
import { useLocale } from "@/shared/i18n/useLocale";

const { t } = useI18n();
const { locale, availableLocales, setLocale } = useLocale();

const localeLabels: Record<LocaleCode, string> = {
  en: "English",
  fa: "فارسی",
  de: "Deutsch",
  ar: "العربية",
  es: "Español",
  fr: "Français",
  hi: "हिन्दी",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  nl: "Nederlands",
  pt: "Português",
  ru: "Русский",
  tr: "Türkçe",
  zh: "中文",
};
</script>

<template>
  <label class="locale glass">
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path
        d="M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5z"
      />
    </svg>
    <span class="locale-code" aria-hidden="true">{{ locale.toUpperCase() }}</span>
    <select
      :value="locale"
      :aria-label="t('nav.language')"
      @change="setLocale(($event.target as HTMLSelectElement).value as LocaleCode)"
    >
      <option v-for="code in availableLocales" :key="code" :value="code">
        {{ localeLabels[code] }}
      </option>
    </select>
  </label>
</template>

<style scoped>
.locale {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding-inline: 12px 14px;
  border-radius: var(--radius-pill);
  color: var(--color-text-primary);
  cursor: pointer;
  transition: transform 160ms var(--ease-out);
}
.locale:active {
  transform: scale(0.97);
}
.locale:focus-within {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.locale-code {
  font-size: var(--text-body-sm);
  font-weight: 620;
  letter-spacing: 0.02em;
}

/* The native select covers the pill invisibly: the OS picker opens on tap, the
   pill itself stays compact (globe + code). */
select {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  font: inherit;
  font-size: 16px; /* no iOS zoom on focus */
  cursor: pointer;
}
</style>
