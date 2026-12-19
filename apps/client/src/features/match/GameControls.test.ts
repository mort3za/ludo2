import { createApp, h, nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { DEFAULT_GAME_OPTIONS, type GameState } from "@ludo/shared";
import en from "@/shared/i18n/locales/en.json";
import GameControls from "./GameControls.vue";

afterEach(() => {
  document.body.innerHTML = "";
});

function state(standings: number[], activeSeat = 2): GameState {
  return {
    gameId: "g1",
    status: "rolling",
    activeSeat,
    diceValue: null,
    consecutiveSixes: 0,
    standings,
    options: { ...DEFAULT_GAME_OPTIONS },
    seats: [
      { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
      { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
      { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
    ],
    tokens: [],
  };
}

async function mount(standings: number[], activeSeat = 2) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({
    render: () =>
      h(GameControls, {
        state: state(standings, activeSeat),
        mySeat: 1,
        legalTokenIds: [],
        actionLocked: false,
      }),
  });
  app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
  app.mount(host);
  await nextTick();
  return host;
}

describe("GameControls", () => {
  it("tells a player who finished mid-game their place", async () => {
    const host = await mount([1]);
    expect(host.textContent).toContain("You finished 1st");
  });

  it("names the player whose turn it is, like their seat plate", async () => {
    const host = await mount([]);
    expect(host.textContent).toContain("Seat 2's turn");
  });

  it("tells the player they are next when the turn comes to them after this one", async () => {
    const host = await mount([], 3);
    expect(host.textContent).toContain("You're next");
  });

  it("skips seats that already finished when working out who is next", async () => {
    // Seat 3 finished, so after seat 2 the turn wraps to me (seat 1).
    const host = await mount([3], 2);
    expect(host.textContent).toContain("You're next");
  });
});
