<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { DButton, DCard } from "@/shared/ui";
import { useSessionStore } from "@/stores/session";
import { useGameResultStore } from "@/stores/game-result";
import { ApiError, guestLogin, refreshToken } from "@/shared/api/client";
import { createWsConnection, type WsConnection } from "@/shared/lib/ws";
import { usePlayerName } from "@/shared/lib/use-player-name";
import ReconnectBanner from "@/features/match/ReconnectBanner.vue";
import type { ServerMessage, LobbyPlayer, GameOptions } from "@ludo/shared";

const props = defineProps<{ roomId: string }>();
const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();
const gameResult = useGameResultStore();
const { playerName } = usePlayerName();

const players = ref<LobbyPlayer[]>([]);
const ownerId = ref("");
const capacity = ref(0);
const options = ref<GameOptions>({
  wallEnabled: false,
  autoMoveEnabled: true,
  timerEnabled: false,
  startGuardEnabled: true,
  consecutiveSixLimitEnabled: false,
});
const gameStarted = ref(false);
const joined = ref(false);
const joinError = ref("");
const connecting = ref(false);
/** Set when the server says this link no longer resolves to a playable room. */
const roomGone = ref<"expired" | "not-found" | null>(null);

const myReady = computed(
  () => players.value.find((p) => p.playerId === session.playerId)?.ready ?? false,
);
const isOwner = computed(() => session.playerId === ownerId.value);
const canStart = computed(
  () => isOwner.value && players.value.length >= 2 && players.value.every((p) => p.ready),
);

/** The setup list shows joiners and bots; the owner is not listed. */
const visiblePlayers = computed(() => {
  return players.value.filter((p) => p.playerId !== ownerId.value);
});

/** House rules, in display order, with their test ids. */
const OPTION_ROWS = [
  {
    key: "wallEnabled",
    label: "room.wallFeature",
    hint: "room.wallFeatureHint",
    testid: "wall-toggle",
  },
  {
    key: "autoMoveEnabled",
    label: "room.autoMove",
    hint: "room.autoMoveHint",
    testid: "auto-move-toggle",
  },
  {
    key: "timerEnabled",
    label: "room.turnTimer",
    hint: "room.turnTimerHint",
    testid: "timer-toggle",
  },
  {
    key: "startGuardEnabled",
    label: "room.startGuard",
    hint: "room.startGuardHint",
    testid: "start-guard-toggle",
  },
  {
    key: "consecutiveSixLimitEnabled",
    label: "room.consecutiveSixLimit",
    hint: "room.consecutiveSixLimitHint",
    testid: "consecutive-six-limit-toggle",
  },
] as const satisfies readonly {
  key: keyof GameOptions;
  label: string;
  hint: string;
  testid: string;
}[];

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

const shareLink = computed(() => `${globalThis.location.origin}/room/${props.roomId}`);
const copied = ref(false);

function copyLink() {
  navigator.clipboard.writeText(shareLink.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}

let ws: WsConnection | null = null;
// Set on unmount: the auth calls before connectWs() are awaited, and a socket
// opened after the page is gone would never be closed.
let unmounted = false;

function handleMessage(msg: ServerMessage) {
  if (msg.type === "lobby") {
    players.value = msg.players;
    ownerId.value = msg.ownerId;
    capacity.value = msg.capacity;
    options.value = msg.options;
  } else if (msg.type === "state" && msg.state.status !== "finished") {
    gameStarted.value = true;
    router.push({ name: "match", params: { roomId: props.roomId } });
  } else if (msg.type === "state") {
    // The link was opened after the game ended (the room is in post-game, so no
    // lobby comes): show the result instead of an empty lobby.
    gameResult.setResult(msg.state);
    router.push({ name: "post-game", params: { roomId: props.roomId } });
  } else if (
    msg.type === "error" &&
    (msg.message === "room-expired" || msg.message === "room-not-found")
  ) {
    // The link is past its lifetime or was never a room. Close the socket so the
    // reconnect backoff doesn't retry a link that can never come back, and say
    // what happened instead of leaving a "Joining…" spinner up.
    roomGone.value = msg.message === "room-expired" ? "expired" : "not-found";
    ws?.close();
  }
}

function connectWs() {
  if (unmounted) return;
  ws = createWsConnection(props.roomId, session.token!);
  ws.onMessage(handleMessage);
  joined.value = true;
}

// Push a name edited from the lobby header to the server so the lobby list
// reflects it live. The initial name is already sent via the WS query string.
watch(playerName, (name) => {
  ws?.send({ type: "set_name", name });
});

async function joinAsGuest() {
  connecting.value = true;
  joinError.value = "";
  try {
    const auth = await guestLogin();
    session.login(auth.token, auth.playerId);
    connectWs();
  } catch (e) {
    joinError.value = e instanceof Error ? e.message : t("home.error");
  } finally {
    connecting.value = false;
  }
}

async function restoreSession() {
  if (!session.token || !session.playerId) {
    await joinAsGuest();
    return;
  }

  connecting.value = true;
  try {
    const auth = await refreshToken(session.token);
    session.login(auth.token, session.playerId);
  } catch (e) {
    // Only a token the server actively rejects (401) is a dead identity. Every
    // other failure — the server restarting during a deploy, a 5xx from the
    // tunnel, a flaky network — is transient, and throwing the identity away
    // there would rejoin a running match under a brand-new player id: the
    // player loses their seat and lands in their own game as a spectator.
    // The stored token stays valid for days, so keep it and let the WebSocket
    // handshake be the judge.
    if (e instanceof ApiError && e.status === 401) {
      session.logout();
      await joinAsGuest();
      return;
    }
  } finally {
    connecting.value = false;
  }
  connectWs();
}

onMounted(() => {
  void restoreSession();
});

onUnmounted(() => {
  unmounted = true;
  ws?.close();
});

function toggleReady() {
  ws?.send({ type: "ready" });
}

function startGame() {
  ws?.send({ type: "start" });
}

function addBot() {
  ws?.send({ type: "add_bot" });
}

function setOption(key: keyof GameOptions, value: boolean) {
  // Optimistic local update; server echoes the authoritative state via lobby.
  options.value = { ...options.value, [key]: value };
  ws?.send({ type: "set_options", options: options.value });
}

function removePlayer(playerId: string) {
  ws?.send({ type: "remove_player", playerId });
}

const canAddBot = computed(
  () => isOwner.value && capacity.value > 0 && players.value.length < capacity.value,
);
</script>

<template>
  <main class="room">
    <ReconnectBanner v-if="ws && !roomGone" :status="ws.status.value" />

    <DCard v-if="roomGone" strong class="room-note" data-testid="room-gone">
      <p class="text-title text-center">
        {{ roomGone === "expired" ? t("room.expired") : t("room.notFound") }}
      </p>
      <p class="mt-2 mb-6 text-center text-body-sm text-text-muted">{{ t("room.expiredHint") }}</p>
      <DButton class="w-full" data-testid="room-gone-play" @click="router.push({ name: 'home' })">
        {{ t("common.play") }}
      </DButton>
    </DCard>

    <DCard v-else-if="connecting && !joined" strong class="room-note">
      <p class="text-center text-body-sm text-text-muted">{{ t("room.joining") }}</p>
    </DCard>

    <DCard v-else-if="!joined" strong class="room-note">
      <p v-if="joinError" class="text-center text-caption text-danger" data-testid="join-error">
        {{ joinError }}
      </p>
    </DCard>

    <template v-else>
      <div class="room-body">
        <h2 class="px-2 text-heading font-[640]">{{ t("room.title") }}</h2>

        <!-- Invite -->
        <DCard class="room-card">
          <div class="flex items-baseline justify-between gap-3">
            <p class="text-body-sm text-text-muted">{{ t("room.sharePrompt") }}</p>
            <p class="tnum shrink-0 text-caption text-text-muted">
              {{ t("room.playerCount", { count: players.length, capacity }) }}
            </p>
          </div>
          <div class="link-field">
            <span class="truncate tnum text-body-sm font-[600] text-text-muted" dir="ltr">{{
              shareLink
            }}</span>
            <button
              type="button"
              class="link-copy"
              :class="copied && 'link-copy--done'"
              @click="copyLink"
            >
              <svg
                v-if="copied"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M5.5 12.5l4 4L18.5 7.5" />
              </svg>
              {{ copied ? t("common.copied") : t("common.copyLink") }}
            </button>
          </div>
        </DCard>

        <!-- Players -->
        <div>
          <p class="label-caps px-2 pb-2">{{ t("room.players") }}</p>
          <ul class="room-list glass" data-testid="player-list">
            <li v-for="p in visiblePlayers" :key="p.playerId" class="member">
              <span class="member-avatar" aria-hidden="true">
                <svg
                  v-if="p.isBot"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.9"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="5" y="8.5" width="14" height="10" rx="3.2" />
                  <path d="M12 5v3.5" />
                  <circle cx="9.4" cy="13.4" r="1.15" fill="currentColor" stroke="none" />
                  <circle cx="14.6" cy="13.4" r="1.15" fill="currentColor" stroke="none" />
                </svg>
                <template v-else>{{ initialOf(p.name) }}</template>
                <span
                  v-if="!p.isBot"
                  class="member-presence"
                  :class="p.connected ? 'bg-presence-on' : 'bg-presence-off'"
                  :title="p.connected ? t('room.connected') : t('room.disconnected')"
                />
              </span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-[15px] font-[620] tracking-[-0.01em]">
                  <bdi>{{ p.name }}</bdi>
                  <span v-if="p.isBot" class="text-caption font-[520] text-text-muted">{{
                    t("common.bot")
                  }}</span>
                  <span
                    v-if="p.playerId === session.playerId"
                    class="text-[13.5px] font-[520] text-text-muted"
                  >
                    · {{ t("match.you") }}
                  </span>
                </p>
                <p class="text-caption text-text-muted">
                  {{ p.connected ? t("room.connected") : t("room.disconnected") }}
                </p>
              </div>
              <span class="pill" :class="p.ready ? 'pill--ready' : 'pill--waiting'">
                {{ p.ready ? t("common.ready") : t("common.notReady") }}
              </span>
              <button
                v-if="isOwner"
                type="button"
                class="member-remove"
                :data-testid="`remove-player-${p.playerId}`"
                :aria-label="p.isBot ? t('room.removeAi') : t('room.removePlayer')"
                @click="removePlayer(p.playerId)"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="M7 7l10 10M17 7L7 17" />
                </svg>
              </button>
            </li>
            <li v-if="canAddBot" class="px-0.5 py-1.5">
              <button type="button" class="add-bot press" data-testid="add-bot-btn" @click="addBot">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5.5v13M5.5 12h13" />
                </svg>
                {{ t("room.addAi") }}
              </button>
            </li>
          </ul>
        </div>

        <!-- House rules -->
        <div data-testid="game-options">
          <p class="label-caps px-2 pb-2">{{ t("room.settings") }}</p>
          <div class="room-list glass">
            <label
              v-for="row in OPTION_ROWS"
              :key="row.key"
              class="option"
              :class="isOwner ? 'cursor-pointer' : 'opacity-60'"
            >
              <span class="min-w-0">
                <span class="block text-[15px] font-[620]">{{ t(row.label) }}</span>
                <span class="block text-caption text-text-muted">{{ t(row.hint) }}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                class="switch"
                :checked="options[row.key]"
                :disabled="!isOwner"
                :data-testid="row.testid"
                @change="setOption(row.key, ($event.target as HTMLInputElement).checked)"
              />
            </label>
          </div>
        </div>
      </div>

      <div class="room-bar glass-strong">
        <DButton
          :variant="myReady ? 'ok' : 'primary'"
          class="room-ready"
          data-testid="ready-btn"
          @click="toggleReady"
        >
          <svg
            v-if="myReady"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5.5 12.5l4 4L18.5 7.5" />
          </svg>
          {{ myReady ? t("room.youreReady") : t("room.imReady") }}
        </DButton>
        <DButton
          v-if="isOwner"
          :disabled="!canStart"
          class="flex-1"
          data-testid="start-btn"
          @click="startGame"
        >
          {{ t("room.startGame") }}
        </DButton>
      </div>
    </template>
  </main>
</template>

<style scoped>
.room {
  flex: 1;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: 12px 12px calc(96px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
}

.room-note {
  margin: auto;
  width: 100%;
  max-width: 380px;
  padding: 28px;
}

.room-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.room-card {
  padding: 14px;
}

.link-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 48px;
  margin-top: 10px;
  padding-inline: 14px 4px;
  border-radius: var(--radius-field);
  background: var(--color-fill);
}

.link-copy {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  height: 40px;
  padding: 0 14px;
  border-radius: 11px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-size: var(--text-body-sm);
  font-weight: 640;
  cursor: pointer;
  transition:
    transform 160ms var(--ease-out),
    background-color 200ms ease;
}
.link-copy:active {
  transform: scale(0.97);
}
.link-copy--done {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.room-list {
  border-radius: var(--radius-card);
  padding: 2px 8px;
}

.member {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: 56px;
  padding-inline: 4px 0;
}
.member + .member,
.option + .option {
  border-top: 0.5px solid var(--color-border);
}

.member-avatar {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  background: var(--color-fill-2);
  color: var(--color-text-primary);
  font-size: 14px;
  font-weight: 680;
}
.member-presence {
  position: absolute;
  inset-inline-end: -1px;
  bottom: -1px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2.5px solid var(--color-surface);
}

.pill {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  flex: none;
  border-radius: var(--radius-pill);
  font-size: 12.5px;
  font-weight: 640;
}
.pill--ready {
  background: var(--color-success-soft);
  color: var(--color-success);
}
.pill--waiting {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.member-remove {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 50%;
  color: var(--color-text-faint);
  cursor: pointer;
}

.add-bot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 44px;
  border-radius: var(--radius-field);
  border: 1.5px dashed var(--color-border);
  font-size: 14.5px;
  font-weight: 620;
  color: var(--color-text-primary);
  cursor: pointer;
}

.option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 4px;
}

/* iOS-style switch on a real checkbox (keeps keyboard and form behavior). */
.switch {
  appearance: none;
  position: relative;
  width: 51px;
  height: 31px;
  flex: none;
  border-radius: var(--radius-pill);
  background: var(--color-fill-2);
  cursor: inherit;
  transition: background-color 200ms ease;
}
.switch::after {
  content: "";
  position: absolute;
  top: 2px;
  inset-inline-start: 2px;
  width: 27px;
  height: 27px;
  border-radius: 50%;
  background: #fff;
  box-shadow:
    0 2px 6px rgba(0, 0, 0, 0.18),
    0 0 0 0.5px rgba(0, 0, 0, 0.06);
  transition: transform 200ms var(--ease-out);
}
.switch:checked {
  background: var(--color-accent);
}
.switch:checked::after {
  transform: translateX(20px);
}
.switch:checked:dir(rtl)::after {
  transform: translateX(-20px);
}
.switch:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.room-bar {
  position: fixed;
  inset-inline: max(8px, calc((100vw - 560px) / 2));
  bottom: max(12px, env(safe-area-inset-bottom));
  display: flex;
  gap: 8px;
  padding: 10px;
  border-radius: var(--radius-sheet);
}
.room-ready {
  flex: 1;
}
.room-bar .d-btn {
  min-height: 52px;
}
</style>
