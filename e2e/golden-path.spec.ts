import { test, expect } from "@playwright/test";

test("golden-path: two players create, join, ready, start, and play", async ({ browser }) => {
  const player1Context = await browser.newContext();
  const player2Context = await browser.newContext();
  const p1 = await player1Context.newPage();
  const p2 = await player2Context.newPage();

  try {
    // Player 1 creates a room from the home page.
    await p1.goto("/");
    await expect(p1.locator("h1")).toContainText("Ludo");
    await p1.getByTestId("play-btn").click();
    await p1.waitForURL(/\/room\/.+/);
    const roomUrl = p1.url();

    // Player 2 opens the share link and lands in the same lobby.
    await p2.goto(roomUrl);
    await expect(p2.getByTestId("ready-btn")).toBeVisible({ timeout: 5000 });
    const p2Name = await p2.evaluate(() => localStorage.getItem("ludo:player-name")!);
    await expect(p1.getByTestId("player-list")).toContainText(p2Name);

    // Both ready; the owner starts.
    await p1.getByTestId("ready-btn").click();
    await p2.getByTestId("ready-btn").click();
    await expect(p1.getByTestId("start-btn")).toBeEnabled();
    await p1.getByTestId("start-btn").click();

    // Both reach the match. Seat 1 (the creator) has the first turn.
    await p1.waitForURL(/\/match\/.+/, { timeout: 5000 });
    await p2.waitForURL(/\/match\/.+/, { timeout: 5000 });
    const p1Dice = p1.getByRole("button", { name: "Roll the dice" });
    await expect(p1Dice).toBeEnabled({ timeout: 5000 });
    // The die is in the active seat's section: player 2 sees it on player 1's
    // plate (display only), so player 2 has no dice button.
    await expect(p2.locator(".plate .dice")).toHaveCount(1);
    await expect(p2.getByRole("button", { name: /dice/i })).toHaveCount(0);

    // Player 1 rolls. With every token in the yard, a 1-5 passes the turn to
    // player 2; a 6 deploys a token and gives player 1 another roll.
    await p1Dice.click();
    await expect(p1.getByRole("button", { name: "Dice", exact: true })).toBeDisabled();
    // count() does not wait for the element, unlike isEnabled(): after a 6,
    // player 2 never gets a die to roll.
    const canRoll = async (page: typeof p1) =>
      (await page.getByRole("button", { name: "Roll the dice", disabled: false }).count()) > 0;
    await expect
      .poll(async () => (await canRoll(p2)) || (await canRoll(p1)), { timeout: 10_000 })
      .toBe(true);
  } finally {
    await player1Context.close();
    await player2Context.close();
  }
});
