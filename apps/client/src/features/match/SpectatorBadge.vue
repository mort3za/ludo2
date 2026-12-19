<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <div class="flex items-center gap-3">
    <span
      class="inline-flex h-7 shrink-0 items-center rounded-pill bg-accent-soft px-3 text-caption font-[640] text-accent"
    >
      {{ t("spectator.badge") }}
    </span>
    <p class="text-body-sm text-text-muted">{{ t("spectator.description") }}</p>
  </div>
</template>
