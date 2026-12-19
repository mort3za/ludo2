<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { DCard } from "@/shared/ui";

const { t } = useI18n();

const version = __APP_VERSION__;
</script>

<template>
  <main class="reading">
    <article class="flex flex-col gap-4">
      <h1 class="px-2 text-display font-[660]">{{ t("about.title") }}</h1>
      <DCard class="flex flex-col gap-3 p-5">
        <p class="text-body">{{ t("about.description") }}</p>
        <dl class="flex flex-col gap-1 text-body-sm">
          <div class="flex gap-2">
            <dt class="text-text-muted">{{ t("about.versionLabel") }}</dt>
            <dd class="tnum font-[620]" dir="ltr">{{ version }}</dd>
          </div>
          <div class="flex gap-2">
            <dt class="text-text-muted">{{ t("about.developerLabel") }}</dt>
            <dd class="font-[620]">Morteza Ziyaeimehr</dd>
          </div>
        </dl>
      </DCard>

      <DCard class="flex flex-col gap-2 p-5">
        <h2 class="text-title">{{ t("about.privacyTitle") }}</h2>
        <p class="text-body-sm text-text-muted">{{ t("about.privacy") }}</p>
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
