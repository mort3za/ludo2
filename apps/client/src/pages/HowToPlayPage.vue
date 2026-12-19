<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { DCard } from "@/shared/ui";

const { t, tm, rt } = useI18n();

const sectionKeys = [
  "objective",
  "setup",
  "turn",
  "movement",
  "capturing",
  "sixes",
  "winning",
  "options",
] as const;
</script>

<template>
  <main class="reading">
    <article class="flex flex-col gap-4">
      <h1 class="px-2 text-display font-[660]">{{ t("howto.title") }}</h1>
      <p class="px-2 text-body text-text-muted">{{ t("howto.intro") }}</p>

      <DCard v-for="key in sectionKeys" :key="key" class="flex flex-col gap-2 p-5">
        <h2 class="text-title">{{ t(`howto.sections.${key}.title`) }}</h2>
        <ul class="flex list-disc flex-col gap-1.5 ps-5 marker:text-text-faint">
          <li v-for="(item, i) in tm(`howto.sections.${key}.items`)" :key="i" class="text-body-sm">
            {{ rt(item) }}
          </li>
        </ul>
      </DCard>
    </article>
  </main>
</template>

<style scoped>
.reading {
  width: 100%;
  max-width: 65ch;
  margin: 0 auto;
  padding: 20px 12px max(28px, env(safe-area-inset-bottom));
}
</style>
