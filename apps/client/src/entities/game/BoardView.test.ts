import { createApp, nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import type { Seat, Token } from "@ludo/shared";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";
import { computeBoardLayout } from "./board-geometry";
import BoardView from "./BoardView.vue";

const seats: Seat[] = [
  { index: 1, state: "active", color: "blue", playerId: "p1", isBot: false },
  { index: 2, state: "active", color: "red", playerId: "p2", isBot: false },
  { index: 3, state: "active", color: "green", playerId: "p3", isBot: false },
  { index: 4, state: "active", color: "yellow", playerId: "p4", isBot: false },
];

const tokens: Token[] = [
  { id: "b1", color: "blue", cell: "T/8" },
  { id: "r1", color: "red", cell: "T/8" },
];

const i18n = createI18n({ legacy: false, locale: "en", messages: { en } });

const mountedApps: Array<{ unmount: () => void }> = [];

afterEach(() => {
  while (mountedApps.length > 0) {
    mountedApps.pop()?.unmount();
  }
  document.body.innerHTML = "";
});

async function renderBoard(options?: {
  hiddenStackBadgeCellId?: string;
  tokens?: Token[];
  animatingTokenId?: string;
}) {
  const container = document.createElement("div");
  document.body.appendChild(container);

  const app = createApp(BoardView, {
    boardSize: 4,
    tokens: options?.tokens ?? tokens,
    seats,
    hiddenStackBadgeCellId: options?.hiddenStackBadgeCellId,
    animatingTokenId: options?.animatingTokenId,
  });
  app.use(i18n);
  mountedApps.push(app);
  app.mount(container);
  await nextTick();

  return container;
}

function hasStackBadge(container: HTMLElement) {
  return container.querySelector('[data-stack-count="2"]') !== null;
}

/** The cell each token is drawn on (after the finished-token fan-out). */
function tokenCells(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-token]")].map(
    (el) => el.dataset.cell ?? "",
  );
}

describe("BoardView", () => {
  it("shows a stack badge when two tokens share a cell", async () => {
    const container = await renderBoard();

    expect(hasStackBadge(container)).toBe(true);
  });

  it("hides the stack badge for the capture cell while a token is being kicked", async () => {
    const container = await renderBoard({ hiddenStackBadgeCellId: "T/8" });

    expect(hasStackBadge(container)).toBe(false);
  });

  it("excludes the animating token so no badge flashes over opponents mid-move", async () => {
    const container = await renderBoard({ animatingTokenId: "b1" });

    expect(hasStackBadge(container)).toBe(false);
  });

  it("fans finished tokens across the full home area in the winner state", async () => {
    const container = await renderBoard({
      tokens: [
        { id: "b1", color: "blue", cell: "H/1/4" },
        { id: "b2", color: "blue", cell: "H/1/4" },
        { id: "b3", color: "blue", cell: "H/1/4" },
        { id: "b4", color: "blue", cell: "H/1/4" },
      ],
    });

    const cells = tokenCells(container);
    const expectedCells = computeBoardLayout(4).homes[0]!.map((cell) => cell.id);

    expect(new Set(cells)).toEqual(new Set(expectedCells));
    expect(hasStackBadge(container)).toBe(false);
  });

  it("spreads finished home tokens across the remaining home cells before the game ends", async () => {
    const container = await renderBoard({
      tokens: [
        { id: "b1", color: "blue", cell: "H/1/2" },
        { id: "b2", color: "blue", cell: "H/1/4" },
        { id: "b3", color: "blue", cell: "H/1/4" },
      ],
    });

    const cells = tokenCells(container);
    const homeCells = computeBoardLayout(4).homes[0]!;
    const expectedCells = [homeCells[1]!, homeCells[2]!, homeCells[3]!].map((cell) => cell.id);

    expect(new Set(cells)).toEqual(new Set(expectedCells));
    expect(hasStackBadge(container)).toBe(false);
  });
});
