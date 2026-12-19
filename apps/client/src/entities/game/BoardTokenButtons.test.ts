import { createApp, nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import type { Token } from "@ludo/shared";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";
import BoardTokenButtons from "./BoardTokenButtons.vue";
import { computeBoardScene } from "./board-engine/scene";

const tokens: Token[] = [
  { id: "b1", color: "blue", cell: "T/8" },
  { id: "r1", color: "red", cell: "T/20" },
];

const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

const mountedApps: Array<{ unmount: () => void }> = [];

afterEach(() => {
  while (mountedApps.length > 0) mountedApps.pop()?.unmount();
  document.body.innerHTML = "";
});

async function renderButtons(legalTokenIds: string[]) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const moves: string[] = [];

  const app = createApp(BoardTokenButtons, {
    scene: computeBoardScene({ boardSize: 4, tokens, legalTokenIds, reducedMotion: false }),
    onMove: (id: string) => moves.push(id),
  });
  app.use(i18n);
  mountedApps.push(app);
  app.mount(container);
  await nextTick();

  return { container, moves };
}

describe("BoardTokenButtons", () => {
  it("renders a labelled button only for each legal token", async () => {
    const { container } = await renderButtons(["b1"]);
    const buttons = [...container.querySelectorAll<HTMLElement>("button")];

    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.dataset.token).toBe("b1");
    expect(buttons[0]!.dataset.cell).toBe("T/8");
    expect(buttons[0]!.getAttribute("aria-label")).toBe("Move Blue token");
    expect(buttons[0]!.tabIndex).toBe(0);
  });

  it("renders no button when nothing is legal", async () => {
    const { container } = await renderButtons([]);

    expect(container.querySelector("button")).toBeNull();
  });

  it("emits move with the token id on click", async () => {
    const { container, moves } = await renderButtons(["b1", "r1"]);

    container.querySelector<HTMLElement>('[data-token="r1"]')!.click();

    expect(moves).toEqual(["r1"]);
  });
});
