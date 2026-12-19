<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { WsStatus } from "@/shared/lib/ws";

defineProps<{
  status: WsStatus;
}>();

const { t } = useI18n();

function reload() {
  globalThis.location.reload();
}
</script>

<template>
  <div v-if="status !== 'connected'" class="banner-host" role="status">
    <div
      class="banner glass-strong"
      :class="status === 'connecting' ? 'banner--warn' : 'banner--danger'"
    >
      <span class="banner-dot" />
      <template v-if="status === 'failed'">
        <span>{{ t("connection.lost") }}</span>
        <button type="button" class="banner-action" @click="reload">
          {{ t("connection.reload") }}
        </button>
      </template>
      <template v-else>
        {{ status === "disconnected" ? t("connection.reconnecting") : t("connection.connecting") }}
      </template>
    </div>
  </div>
</template>

<style scoped>
.banner-host {
  position: fixed;
  inset-inline: 0;
  top: max(60px, calc(env(safe-area-inset-top) + 48px));
  z-index: 50;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.banner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 0 16px 0 14px;
  border-radius: var(--radius-pill);
  font-size: var(--text-body-sm);
  font-weight: 600;
}

.banner-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}
.banner--warn {
  color: var(--color-warning);
}
.banner--danger {
  color: var(--color-danger);
}

.banner-action {
  min-height: 32px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--color-fill-2);
  color: var(--color-text-primary);
  font-weight: 640;
  cursor: pointer;
}
</style>
