import { createApp, h, nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { DEFAULT_GAME_OPTIONS, type GameState } from "@ludo/shared";
import en from "@/shared/i18n/locales/en.json";
import GameControls from "./GameControls.vue";

afterEach(() => {
  document.body.innerHTML = "";
});

function state(standings: number[]): GameState {
  return {
    gameId: "g1",
    status: "rolling",
    activeSeat: 2,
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

async function mount(standings: number[]) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({
    render: () =>
      h(GameControls, {
        state: state(standings),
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

  it("shows the normal turn status before the player finishes", async () => {
    const host = await mount([]);
    expect(host.textContent).toContain("Their turn");
  });
});
