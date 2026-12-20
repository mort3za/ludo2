<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import type { Seat } from "@ludo/shared";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useSessionStore } from "@/stores/session";
import { useGameResultStore } from "@/stores/game-result";
import { createWsConnection, type WsConnection } from "@/shared/lib/ws";
import { useGameAnimation } from "@/features/match/use-game-animation";
import { captureCue } from "@/features/match/capture-cue";
import { playSound } from "@/shared/lib/use-sound";
import { legalMoves, TIMINGS, type PlayerColor } from "@ludo/shared";
import type { ServerMessage } from "@ludo/shared";
import { playerColorHex } from "@/entities/game/board-geometry";
import BoardView from "@/entities/game/BoardView.vue";
import BoardDice from "@/features/match/BoardDice.vue";
import GameControls from "@/features/match/GameControls.vue";
import SeatPlate from "@/features/match/SeatPlate.vue";
import ReconnectBanner from "@/features/match/ReconnectBanner.vue";
import SpectatorBadge from "@/features/match/SpectatorBadge.vue";
import CaptureToast from "@/features/match/CaptureToast.vue";
import { SettingsButton, SoundToggle, ThemeSelect } from "@/shared/ui";
import { useMediaQuery } from "@/shared/lib/use-media-query";
import { useShortcuts } from "@/shared/lib/use-shortcuts";

const props = defineProps<{ roomId: string }>();
const { t } = useI18n();
const vueRouter = useRouter();
const session = useSessionStore();
const gameResultStore = useGameResultStore();
const lastCapture = ref<{ color: PlayerColor } | undefined>(undefined);
const seatConnectionState = ref<Map<number, boolean>>(new Map());
const {
  gameState,
  animating,
  stackingTokenId,
  movingPath,
  lastRolledValue,
  rollNonce,
  isActionLocked,
  handleMessage,
} = useGameAnimation(
  (msg) => {
    // The dice sound is played by BoardDice, which starts the throw on its clock.

    // A reconnect/resync mid-move gets no "turn", only the state's deadline.
    if (msg.type === "state" && msg.deadline !== undefined) {
      deadline.value = msg.deadline;
    }

    if (msg.type === "state") turnSeat = msg.state.activeSeat;

    if (msg.type === "turn") {
      deadline.value = msg.deadline;
      // Cue only when the turn comes to us from another seat. A bonus turn
      // (we are already playing) and the turn replayed after a reconnect stay
      // silent, and other players' turns make no sound at all.
      if (msg.seat === mySeat.value && msg.seat !== turnSeat) playSound("myTurn");
      turnSeat = msg.seat;
    }

    // Fresh game (every token still in its yard) — announce the start.
    if (
      msg.type === "state" &&
      msg.state.status !== "finished" &&
      msg.state.diceValue === null &&
      msg.state.tokens.every((t) => t.cell.startsWith("Y/"))
    ) {
      playSound("gameStart");
    }

    if (msg.type === "presence") {
      seatConnectionState.value.set(msg.seat, msg.connected);
    }

    if (msg.type === "captured" && gameState.value) {
      const token = gameState.value.tokens.find((t) => t.id === msg.tokenId);
      if (token) {
        lastCapture.value = { color: token.color };
        // The capture cue starts with its own hit: drop the set-down knock.
        if (landTimer !== null) clearTimeout(landTimer);
        landTimer = null;
        playSound(captureCue(gameState.value, mySeat.value, token.color));
      }
    }

    if (msg.type === "finished") {
      playSound(msg.standings[0] === mySeat.value ? "win" : "gameOver");
      if (gameState.value) {
        gameResultStore.setResult(gameState.value);
        vueRouter.push({ name: "post-game", params: { roomId: props.roomId } });
      }
    }
  },
  // One knock per move, not per square: each hop pushes the cue back, so it
  // plays one hop after the last, when the token's glide reaches its cell.
  () => {
    if (landTimer !== null) clearTimeout(landTimer);
    landTimer = setTimeout(() => {
      landTimer = null;
      playSound("tokenLand");
    }, TIMINGS.tokenStep);
  },
);

/**
 * Cell whose stack badge should be suppressed: the destination cell during a
 * capture handoff, including the brief window after the moving token arrives
 * but before the captured-token message lands.
 */
const hiddenStackBadgeCellId = computed<string | undefined>(() => {
  const anim = animating.value;
  if (!anim) return undefined;
  if (anim.type === "capture") return anim.from;
  if (anim.type === "move") {
    const mover = gameState.value?.tokens.find((t) => t.id === anim.tokenId);
    const occupant = gameState.value?.tokens.find(
      (t) => t.id !== anim.tokenId && t.cell === anim.to && t.color !== mover?.color,
    );
    if (occupant) return anim.to;
  }
  return undefined;
});

const deadline = ref<number>(0);
const pendingAction = ref(false);
let ws: WsConnection | null = null;
/** Pending set-down knock for the move in progress (see the onStep callback). */
let landTimer: ReturnType<typeof setTimeout> | null = null;
/** Seat of the last turn we saw, so a bonus turn does not cue "myTurn" again. */
let turnSeat: number | null = null;

/**
 * The socket is open. `ws.send` drops a message while it is not, so an action
 * then would be lost: the die would shake with no `rolled` to come. Kept in
 * sync with `ws.status` from onMounted (`ws` itself is not reactive).
 */
const connected = ref(false);
const canSendAction = computed(
  () => connected.value && !pendingAction.value && !isActionLocked.value,
);

/** Find the local player's seat index, or null if spectator. */
const mySeat = computed(() => {
  if (!gameState.value) return null;
  const seat = gameState.value.seats.find((s) => s.playerId === session.playerId);
  return seat?.index ?? null;
});

/**
 * Watching only: no seat, or a seat that was kicked (vacant). A kicked player
 * stays connected as a spectator (gameplay §5); `mySeat` still points at their
 * old seat so the board keeps its orientation.
 */
const isSpectator = computed(() => {
  const seat = gameState.value?.seats.find((s) => s.playerId === session.playerId);
  return !seat || seat.state !== "active";
});

/** Whether the local player may roll right now (drives the center dice button). */
const canRoll = computed(() => {
  const state = gameState.value;
  if (!state || mySeat.value === null) return false;
  if (state.activeSeat !== mySeat.value) return false;
  if (state.status !== "rolling") return false;
  return canSendAction.value;
});

/**
 * Seat whose die throws: the active seat. Its die is in its own section (my
 * sheet, or that player's plate). My die stays in my sheet on other turns too,
 * dimmed, but only the active seat's die throws, so a throw and its sound play
 * once.
 */
const diceSeat = computed(() =>
  gameState.value && gameState.value.status !== "finished" ? gameState.value.activeSeat : null,
);
/** The die shows only this turn's roll: a die that just moved in starts blank-faced (default). */
const diceValue = computed(() =>
  gameState.value?.diceValue === null ? null : lastRolledValue.value,
);
const isMyDiceTurn = computed(() => mySeat.value !== null && diceSeat.value === mySeat.value);
/** My own rolls only, so my die does not throw when another player rolls. */
const myRollNonce = ref(0);
watch(rollNonce, () => {
  if (isMyDiceTurn.value) myRollNonce.value++;
});
/** My last rolled number, kept on my die while the others play. */
const myLastValue = ref<number | null>(null);
watch(diceValue, (value) => {
  if (isMyDiceTurn.value && value !== null) myLastValue.value = value;
});
/** On my turn the live value (null while it throws); else my last number. */
const myDiceValue = computed(() => (isMyDiceTurn.value ? diceValue.value : myLastValue.value));

/** Active seat's color, used to tint the dice "ready" glow. */
const activeSeatColor = computed(() => {
  const seat = gameState.value?.seats.find((s) => s.index === gameState.value?.activeSeat);
  return seat ? playerColorHex(seat.color) : undefined;
});

/**
 * The die on another player's plate: display only, hidden from assistive tech,
 * and its sound plays as if from across the table.
 */
const watchedDice = computed(() => ({
  value: diceValue.value,
  rollNonce: rollNonce.value,
  canRoll: false,
  color: activeSeatColor.value,
  interactive: false,
  distant: true,
}));

/** My turn and I still play: the sheet border takes my color. */
const isMyTurnToPlay = computed(() => {
  const state = gameState.value;
  const seat = mySeat.value;
  return (
    state !== null &&
    seat !== null &&
    !isSpectator.value &&
    state.status !== "finished" &&
    state.activeSeat === seat &&
    !state.standings.includes(seat)
  );
});

/** The local player's legal moves right now (empty when it is not their pick). */
const myLegalMoves = computed(() => {
  const state = gameState.value;
  if (!state || mySeat.value === null) return [];
  if (isActionLocked.value) return [];
  if (state.activeSeat !== mySeat.value) return [];
  if (state.status !== "moving" && state.status !== "rolling") return [];
  if (state.diceValue === null) return [];

  const seatTokens = state.tokens.filter((t) => {
    const seat = state.seats.find((s) => s.color === t.color);
    return seat?.index === mySeat.value;
  });

  const moves = legalMoves(
    seatTokens,
    state.diceValue,
    mySeat.value,
    state.seats.length,
    state.tokens,
    state.options.wallEnabled,
    state.options.startGuardEnabled,
  );
  return moves;
});

const legalTokenIds = computed(() => myLegalMoves.value.map((m) => m.tokenId));
/** Where each legal token would land — drawn as dashed ghosts on the board. */
const ghostCells = computed(() => [...new Set(myLegalMoves.value.map((m) => m.to))]);

/**
 * Tokens in each color's home column (the home pips on the plates). It reads every
 * token's cell, so it re-runs on every move; returning the previous map when
 * nothing changed keeps the whole match page from re-rendering per move.
 */
const homeCounts = computed<Map<string, number>>((previous) => {
  const counts = new Map<string, number>();
  for (const token of gameState.value?.tokens ?? []) {
    if (token.cell.startsWith("H/")) counts.set(token.color, (counts.get(token.color) ?? 0) + 1);
  }
  const same =
    previous !== undefined &&
    previous.size === counts.size &&
    [...counts].every(([color, n]) => previous.get(color) === n);
  return same ? previous : counts;
});

/** Seats with a player, in turn order starting after mine (from seat 1 for spectators). */
const seatsInTurnOrder = computed<Seat[]>(() => {
  const seats = (gameState.value?.seats ?? []).filter((s) => s.state !== "empty");
  const start = mySeat.value ?? 0;
  return [...seats].sort((a, b) => ((a.index - start + 64) % 64) - ((b.index - start + 64) % 64));
});
const mySeatData = computed(() => gameState.value?.seats.find((s) => s.index === mySeat.value));

const myColorHex = computed(() =>
  mySeatData.value ? playerColorHex(mySeatData.value.color) : undefined,
);
const opponents = computed(() => seatsInTurnOrder.value.filter((s) => s.index !== mySeat.value));
/** Side rails next to the board (landscape tablets and desktops). */
const isWide = useMediaQuery("(min-width: 640px) and (min-aspect-ratio: 5/4)");
/** Short landscape (phones on their side): the end rail only has room for the sheet. */
const isShort = useMediaQuery("(max-height: 560px)");

/** Desktop rails: first half of the turn order on the start side, the rest on the end side. */
const railSplit = computed(() =>
  isWide.value && isShort.value ? opponents.value.length : Math.ceil(opponents.value.length / 2),
);
const railStart = computed(() => opponents.value.slice(0, railSplit.value));
const railEnd = computed(() => opponents.value.slice(railSplit.value));
const plateVariant = computed(() =>
  isWide.value ? "rail" : opponents.value.length > 3 ? "dense" : "row",
);

function plateProps(seat: Seat) {
  return {
    seat,
    homeCount: homeCounts.value.get(seat.color) ?? 0,
    connected: seatConnectionState.value.get(seat.index) ?? true,
    active: gameState.value?.activeSeat === seat.index && gameState.value.status !== "finished",
    deadline: deadline.value,
  };
}

/**
 * Provably-impossible state: it's our turn to move, the dice is rolled, we're
 * not mid-animation, yet there are no legal moves. The server never sits here —
 * it auto-passes turns with no legal moves and sends a "turn" message — so if we
 * land in it, our local state has drifted from the server's (a dropped/late
 * message, or setTimeout-driven timers throttled while the tab was backgrounded).
 * Left alone this deadlocks the game, so we recover by requesting a resync.
 */
const isDeadlocked = computed(() => {
  const state = gameState.value;
  return (
    state !== null &&
    mySeat.value !== null &&
    state.activeSeat === mySeat.value &&
    state.status === "moving" &&
    !isActionLocked.value &&
    state.diceValue !== null &&
    legalTokenIds.value.length === 0
  );
});

// Grace period so a legitimately-late "turn" message (slow network) can still
// arrive and resolve the state before we ask the server to re-send everything.
const RESYNC_GRACE_MS = 1500;
let resyncTimer: ReturnType<typeof setTimeout> | null = null;
watch(isDeadlocked, (stuck) => {
  if (resyncTimer !== null) {
    clearTimeout(resyncTimer);
    resyncTimer = null;
  }
  if (!stuck) return;
  resyncTimer = setTimeout(() => {
    resyncTimer = null;
    if (isDeadlocked.value) ws?.send({ type: "resync" });
  }, RESYNC_GRACE_MS);
});

function onServerMessage(msg: ServerMessage) {
  if (import.meta.env.DEV) console.log("[ws]", msg.type, msg);
  pendingAction.value = false;
  handleMessage(msg);

  // Server restarted: fresh lobby room means game session is gone — go back to room
  if (msg.type === "lobby") {
    vueRouter.push({ name: "room", params: { roomId: props.roomId } });
    return;
  }

  // Safety net: session missing (e.g. server restart race) — go back to room
  if (msg.type === "error" && msg.message === "no-game") {
    vueRouter.push({ name: "room", params: { roomId: props.roomId } });
    return;
  }

  // The match link ran out (or never existed). The room page owns that message,
  // so hand off to it rather than duplicating the explanation here.
  if (
    msg.type === "error" &&
    (msg.message === "room-expired" || msg.message === "room-not-found")
  ) {
    vueRouter.push({ name: "room", params: { roomId: props.roomId } });
    return;
  }
}

function onRoll() {
  if (!canSendAction.value) return;
  pendingAction.value = true;
  ws?.send({ type: "roll" });
}

const board = ref<InstanceType<typeof BoardView> | null>(null);
const myDice = ref<InstanceType<typeof BoardDice> | null>(null);

/**
 * Space rolls through my die, so it shakes as on a tap. When I cannot roll,
 * Space is left to the browser: on a focused token it moves that token.
 * The arrows move the focus between my legal tokens (the board never mirrors,
 * so they do not flip in RTL); Enter or Space then moves the focused one.
 */
useShortcuts({
  Space: () => {
    if (!canRoll.value || !myDice.value) return false;
    myDice.value.roll();
  },
  ArrowRight: () => board.value?.focusToken(1) ?? false,
  ArrowDown: () => board.value?.focusToken(1) ?? false,
  ArrowLeft: () => board.value?.focusToken(-1) ?? false,
  ArrowUp: () => board.value?.focusToken(-1) ?? false,
});

function onMove(tokenId: string) {
  if (!canSendAction.value) return;
  playSound("tokenSelect");
  pendingAction.value = true;
  ws?.send({ type: "move", tokenId });
}

// Dev-only: jump the live game to a named test scenario (see server debug-scenarios.ts).
const isDev = import.meta.env.DEV;
const debugScenarios = ["home-stretch", "home-jump", "move-over-opponents", "win-now"];
function onDebugScenario(scenario: string) {
  ws?.send({ type: "debug_set_state", scenario });
}
function onDebugUndo() {
  ws?.send({ type: "debug_undo" });
}
// Dev-only: force a seat's next roll to a chosen value. Defaults to my own seat.
const debugDiceSeatOverride = ref<number | null>(null);
const debugDiceSeat = computed<number | null>({
  get: () => debugDiceSeatOverride.value ?? mySeat.value,
  set: (v) => {
    debugDiceSeatOverride.value = v;
  },
});
const debugDiceValue = ref(6);
function onDebugSetDice() {
  const seat = debugDiceSeat.value;
  if (seat === null) return;
  ws?.send({ type: "debug_set_dice", seat, value: debugDiceValue.value });
}

onMounted(() => {
  if (!session.token) {
    vueRouter.push({ name: "room", params: { roomId: props.roomId } });
    return;
  }
  ws = createWsConnection(props.roomId, session.token);
  ws.onMessage(onServerMessage);
  watch(ws.status, (status) => (connected.value = status === "connected"), {
    immediate: true,
  });
});

onUnmounted(() => {
  if (resyncTimer !== null) clearTimeout(resyncTimer);
  if (landTimer !== null) clearTimeout(landTimer);
  ws?.close();
});
</script>

<template>
  <main
    class="match"
    :class="{ 'match--wide': isWide }"
    :style="{
      '--plate-cols': Math.min(Math.max(opponents.length, 1), opponents.length > 3 ? 4 : 3),
    }"
  >
    <CaptureToast :capture="lastCapture" />
    <ReconnectBanner v-if="ws" :status="ws.status.value" />

    <header class="match-top">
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
          <path d="M14 4.5h3.5a2 2 0 012 2v11a2 2 0 01-2 2H14" />
          <path d="M10 8l-4 4 4 4" />
          <path d="M6.5 12H15" />
        </svg>
      </router-link>
      <div class="flex items-center gap-2">
        <SoundToggle />
        <ThemeSelect />
        <SettingsButton />
      </div>
    </header>

    <template v-if="gameState">
      <div class="opponents">
        <section class="rail rail--start">
          <SeatPlate
            v-for="seat in railStart"
            :key="seat.index"
            v-bind="plateProps(seat)"
            :variant="plateVariant"
          >
            <template v-if="seat.index === diceSeat" #dice>
              <BoardDice v-bind="watchedDice" />
            </template>
          </SeatPlate>
        </section>
        <section class="rail rail--end">
          <SeatPlate
            v-for="seat in railEnd"
            :key="seat.index"
            v-bind="plateProps(seat)"
            :variant="plateVariant"
          >
            <template v-if="seat.index === diceSeat" #dice>
              <BoardDice v-bind="watchedDice" />
            </template>
          </SeatPlate>
        </section>
      </div>

      <div class="stage">
        <div class="board-box">
          <BoardView
            ref="board"
            :board-size="gameState.seats.length"
            :local-seat="mySeat ?? undefined"
            :tokens="gameState.tokens"
            :legal-token-ids="legalTokenIds"
            :ghost-cells="ghostCells"
            :ghost-color="activeSeatColor"
            :animating-token-id="stackingTokenId ?? animating?.tokenId"
            :moving-path="movingPath"
            :hidden-stack-badge-cell-id="hiddenStackBadgeCellId"
            :seats="gameState.seats"
            @move="onMove"
          />
        </div>
      </div>

      <section
        class="sheet glass-strong"
        :class="{ 'sheet--my-turn': isMyTurnToPlay }"
        :style="{ '--sheet-ring': myColorHex }"
      >
        <template v-if="mySeat !== null && !isSpectator && mySeatData">
          <GameControls
            :state="gameState"
            :my-seat="mySeat"
            :legal-token-ids="legalTokenIds"
            :action-locked="isActionLocked"
          />
          <div class="sheet-row">
            <SeatPlate v-bind="plateProps(mySeatData)" variant="self" you />
            <!-- Off my turn my die stays, dimmed, with my last number. -->
            <div class="sheet-dice" :class="{ 'sheet-dice--idle': !isMyDiceTurn }">
              <BoardDice
                ref="myDice"
                :value="myDiceValue"
                :roll-nonce="myRollNonce"
                :can-roll="canRoll"
                :color="activeSeatColor"
                @roll="onRoll"
              />
            </div>
          </div>
        </template>
        <SpectatorBadge v-else />
      </section>
    </template>

    <p v-else class="match-loading text-body-sm text-text-muted">
      {{ t("match.loadingGame") }}
    </p>

    <details
      v-if="isDev && mySeat !== null"
      dir="ltr"
      class="fixed top-16 left-3 z-50 font-sans text-body-sm"
    >
      <summary
        class="cursor-pointer list-none rounded border border-border bg-surface-card px-3 py-1.5 text-text-muted shadow-sm select-none hover:bg-surface-muted"
      >
        🐛 Debug
      </summary>
      <div
        class="absolute top-full left-0 mt-1 flex w-max flex-col gap-1 rounded border border-border bg-surface-card p-1 shadow-sm"
      >
        <button
          v-for="scenario in debugScenarios"
          :key="scenario"
          type="button"
          class="cursor-pointer rounded px-3 py-1.5 text-left text-text-muted hover:bg-surface-muted"
          @click="onDebugScenario(scenario)"
        >
          {{ scenario }}
        </button>
        <button
          type="button"
          class="cursor-pointer rounded px-3 py-1.5 text-left text-text-muted hover:bg-surface-muted"
          @click="onDebugUndo"
        >
          ↩ undo
        </button>
        <div v-if="gameState" class="flex items-center gap-1 px-1 pt-1">
          <select
            v-model.number="debugDiceSeat"
            class="cursor-pointer rounded border border-border bg-surface-card px-1 py-1 text-text-muted"
          >
            <option v-for="seat in gameState.seats" :key="seat.index" :value="seat.index">
              {{ seat.color }}{{ seat.index === mySeat ? " (me)" : "" }}
            </option>
          </select>
          <select
            v-model.number="debugDiceValue"
            class="cursor-pointer rounded border border-border bg-surface-card px-1 py-1 text-text-muted"
          >
            <option v-for="n in 6" :key="n" :value="n">{{ n }}</option>
          </select>
          <button
            type="button"
            class="cursor-pointer rounded px-2 py-1 text-text-muted hover:bg-surface-muted"
            @click="onDebugSetDice"
          >
            🎲 set
          </button>
        </div>
      </div>
    </details>
  </main>
</template>

<style scoped>
/*
 * Phone: top bar, opponents strip, board, bottom sheet — one screen, no scroll.
 * Wide (landscape tablet, desktop): rails on both sides of the board, the sheet
 * at the bottom of the end rail. Grid columns follow the writing direction, so
 * the chrome flips in RTL while the board itself never mirrors.
 */
.match {
  height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  grid-template-areas: "top" "plates" "stage" "sheet";
  gap: 10px;
  padding: max(12px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
    max(12px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
  overflow: hidden;
}

.match-top {
  grid-area: top;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 4px;
}

.opponents {
  grid-area: plates;
  display: grid;
  grid-template-columns: repeat(var(--plate-cols), minmax(0, 1fr));
  gap: 8px;
}
.rail {
  display: contents;
}

.stage {
  grid-area: stage;
  min-height: 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.board-box {
  width: min(100cqw, 100cqh);
}

.sheet {
  grid-area: sheet;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-block: 18px;
  padding-inline: 20px 18px;
  border-radius: var(--radius-sheet);
  container: sheet / inline-size;
}
/* My color on my turn: an overlay that only fades, so nothing but opacity animates. */
.sheet {
  position: relative;
}
.sheet::after {
  content: "";
  position: absolute;
  /* Over the 1px glass edge, so the ring sits flush with the outside of the sheet. */
  inset: -1px;
  border-radius: inherit;
  border: 2px solid var(--sheet-ring, transparent);
  pointer-events: none;
  opacity: 0;
  transition: opacity 160ms var(--ease-out);
}
.sheet--my-turn::after {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .sheet::after {
    transition: none;
  }
}
.sheet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.sheet-dice {
  width: 76px;
  height: 76px;
  flex: none;
  margin-inline-end: 6px;
  transition:
    opacity 200ms var(--ease-out),
    transform 200ms var(--ease-out);
}
/* Not my turn: faded and a little smaller (compositor-only, no filter). */
.sheet-dice--idle {
  opacity: 0.4;
  transform: scale(0.88);
}
@media (prefers-reduced-motion: reduce) {
  .sheet-dice {
    transition: none;
  }
}
/* Narrow sheet (wide layout, side rail): my plate and the dice do not fit on
   one row, so the dice goes under the plate instead of over my name. */
@container sheet (width < 280px) {
  .sheet-row {
    flex-direction: column;
    align-items: stretch;
  }
  .sheet-dice {
    align-self: center;
    margin-inline-end: 0;
  }
}

.match-loading {
  grid-area: stage;
  place-self: center;
}

.match--wide {
  /* The board column is as large as the height allows, leaving the rails at
     least 170 px each; the rails share what is left. */
  --board-size: min(calc(100dvh - 104px), calc(100vw - 2 * 170px - 96px));
  grid-template-columns: minmax(0, 1fr) var(--board-size) minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas:
    "top top top"
    "start stage end"
    "start stage sheet";
  gap: 16px 24px;
  padding: 18px 24px;
}
.match--wide .opponents {
  display: contents;
}
.match--wide .rail {
  width: 100%;
  max-width: 320px;
  justify-self: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
}
.match--wide .rail--start {
  grid-area: start;
}
.match--wide .rail--end {
  grid-area: end;
}
.match--wide .sheet {
  align-self: end;
  width: 100%;
  max-width: 340px;
  justify-self: center;
}
</style>
