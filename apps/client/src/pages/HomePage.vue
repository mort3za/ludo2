<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { DButton, LocaleSelect, PlayerNameButton, SettingsButton, ThemeSelect } from "@/shared/ui";
import BoardView from "@/entities/game/BoardView.vue";
import type { Seat, Token } from "@ludo/shared";
import { guestLogin, createRoom } from "@/shared/api/client";
import { useSessionStore } from "@/stores/session";

const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();
const loading = ref(false);

/** A still life for the hero: the real board, a few tokens mid-game. */
const PREVIEW_SEATS: Seat[] = (["blue", "red", "green", "yellow"] as const).map((color, i) => ({
  index: i + 1,
  state: "active",
  color,
  playerId: null,
  isBot: false,
}));
const PREVIEW_TOKENS: Token[] = [
  { id: "b1", color: "blue", cell: "T/3" },
  { id: "b2", color: "blue", cell: "Y/1/2" },
  { id: "r1", color: "red", cell: "T/16" },
  { id: "g1", color: "green", cell: "H/3/3" },
  { id: "y1", color: "yellow", cell: "T/37" },
  { id: "y2", color: "yellow", cell: "Y/4/1" },
];
const error = ref("");

async function play() {
  error.value = "";
  loading.value = true;
  try {
    const auth = await guestLogin();
    session.login(auth.token, auth.playerId);
    const { roomId } = await createRoom();
    await router.push({ name: "room", params: { roomId } });
  } catch (e) {
    error.value = e instanceof Error ? e.message : t("home.error");
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <main class="home">
    <header class="home-top">
      <PlayerNameButton />
      <div class="flex items-center gap-2">
        <LocaleSelect />
        <ThemeSelect />
        <SettingsButton />
      </div>
    </header>

    <div class="home-hero" aria-hidden="true">
      <BoardView :board-size="4" :local-seat="1" :seats="PREVIEW_SEATS" :tokens="PREVIEW_TOKENS" />
    </div>

    <div class="home-copy">
      <h1 class="text-hero font-[680]">{{ t("common.title") }}</h1>
      <p class="mt-3 max-w-[300px] text-body text-text-muted">{{ t("home.tagline") }}</p>
    </div>

    <div class="home-cta">
      <DButton :disabled="loading" data-testid="play-btn" class="w-full text-[17px]" @click="play">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" class="rtl:-scale-x-100">
          <path
            d="M8 5.8v12.4a.9.9 0 001.36.77l10.1-6.2a.9.9 0 000-1.54L9.36 5.03A.9.9 0 008 5.8z"
            fill="currentColor"
          />
        </svg>
        {{ loading ? t("home.creating") : t("common.play") }}
      </DButton>
      <p v-if="error" class="mt-2 text-center text-caption text-danger">{{ error }}</p>

      <div class="mt-2.5 flex gap-2.5">
        <router-link
          to="/how-to-play"
          class="d-btn d-btn--quiet flex-1"
          data-testid="how-to-play-btn"
        >
          {{ t("common.howToPlay") }}
        </router-link>
        <router-link to="/about" class="d-btn d-btn--quiet flex-1" data-testid="about-btn">
          {{ t("common.about") }}
        </router-link>
      </div>
    </div>
  </main>
</template>

<style scoped>
.home {
  min-height: 100dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  gap: 20px;
  width: 100%;
  max-width: 460px;
  margin: 0 auto;
  padding: max(12px, env(safe-area-inset-top)) 16px max(28px, env(safe-area-inset-bottom));
}

.home-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.home-hero {
  min-height: 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.home-hero > * {
  width: min(100cqw, 100cqh, 380px);
}

.home-copy {
  padding: 0 8px;
}
</style>
