import { describe, expect, it } from "vitest";
import { TIMINGS } from "@ludo/shared";
import type { Seat, Token } from "@ludo/shared";
import type { MovingPath } from "@/features/match/use-game-animation";
import { computeBoardLayout } from "../board-geometry";
import { computeBoardScene } from "./scene";
import type { Scene, SceneInput } from "./scene";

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

function sceneOf(input?: Partial<SceneInput>): Scene {
  return computeBoardScene({ boardSize: 4, tokens, seats, reducedMotion: false, ...input });
}

const hasStackBadge = (scene: Scene) => scene.badges.some((b) => b.count === 2);

/** The cell each token is drawn on (after the finished-token fan-out). */
const tokenCells = (scene: Scene) => scene.tokens.map((token) => token.displayCell);

const centerOf = (scene: Scene, cell: string) => {
  const { x, y } = computeBoardLayout(scene.geometry.boardSize)
    .track.concat(computeBoardLayout(scene.geometry.boardSize).homes.flat())
    .find((c) => c.id === cell)!;
  return { x, y };
};

describe("computeBoardScene", () => {
  it("shows a stack badge when two tokens share a cell", () => {
    expect(hasStackBadge(sceneOf())).toBe(true);
  });

  it("hides the stack badge for the capture cell while a token is being kicked", () => {
    expect(hasStackBadge(sceneOf({ hiddenStackBadgeCellId: "T/8" }))).toBe(false);
  });

  it("excludes the animating token so no badge flashes over opponents mid-move", () => {
    expect(hasStackBadge(sceneOf({ animatingTokenId: "b1" }))).toBe(false);
  });

  it("fans finished tokens across the full home area in the winner state", () => {
    const scene = sceneOf({
      tokens: [
        { id: "b1", color: "blue", cell: "H/1/4" },
        { id: "b2", color: "blue", cell: "H/1/4" },
        { id: "b3", color: "blue", cell: "H/1/4" },
        { id: "b4", color: "blue", cell: "H/1/4" },
      ],
    });

    const expectedCells = computeBoardLayout(4).homes[0]!.map((cell) => cell.id);

    expect(new Set(tokenCells(scene))).toEqual(new Set(expectedCells));
    expect(hasStackBadge(scene)).toBe(false);
  });

  it("spreads finished home tokens across the remaining home cells before the game ends", () => {
    const scene = sceneOf({
      tokens: [
        { id: "b1", color: "blue", cell: "H/1/2" },
        { id: "b2", color: "blue", cell: "H/1/4" },
        { id: "b3", color: "blue", cell: "H/1/4" },
      ],
    });

    const homeCells = computeBoardLayout(4).homes[0]!;
    const expectedCells = [homeCells[1]!, homeCells[2]!, homeCells[3]!].map((cell) => cell.id);

    expect(new Set(tokenCells(scene))).toEqual(new Set(expectedCells));
    expect(hasStackBadge(scene)).toBe(false);
  });

  it("lifts each extra token of a stack and puts a wall frame on a same-color pair", () => {
    const scene = sceneOf({
      tokens: [
        { id: "b1", color: "blue", cell: "T/8" },
        { id: "b2", color: "blue", cell: "T/8" },
      ],
    });
    const [first, second] = scene.tokens;

    expect(first!.cy - second!.cy).toBeCloseTo(0.09);
    expect(scene.walls.map((w) => w.cell)).toEqual(["T/8"]);
  });

  it("orders tokens by z: others, then legal, then the animating one", () => {
    const scene = sceneOf({
      tokens: [
        { id: "a", color: "blue", cell: "T/3" },
        { id: "b", color: "blue", cell: "T/5" },
        { id: "c", color: "blue", cell: "T/7" },
        { id: "d", color: "blue", cell: "T/9" },
      ],
      legalTokenIds: ["a", "c"],
      animatingTokenId: "a",
    });

    expect(scene.tokens.map((t) => [t.id, t.z])).toEqual([
      ["b", 1],
      ["d", 1],
      ["c", 2],
      ["a", 3],
    ]);
  });

  describe("moving path", () => {
    const movingPath: MovingPath = {
      tokenId: "b1",
      from: "T/8",
      path: ["T/9", "T/10", "T/11"],
      startAt: 1016,
      nonce: 7,
    };

    it("rests the moving token on the end of its path and glides over the whole path", () => {
      const scene = sceneOf({
        tokens: [{ id: "b1", color: "blue", cell: "T/8" }],
        animatingTokenId: "b1",
        movingPath,
      });
      const token = scene.tokens[0]!;
      const glide = scene.glide!;

      expect(token.displayCell).toBe("T/11");
      expect(glide.points).toHaveLength(movingPath.path.length + 1);
      expect(glide.points.at(-1)).toEqual({ cx: token.cx, cy: token.cy });
      expect(glide).toMatchObject({
        tokenId: "b1",
        nonce: 7,
        start: 1016,
        duration: 3 * TIMINGS.tokenStep,
      });
    });

    it("does not glide under reduced motion, or for a token that is not animating", () => {
      const base = { tokens: [{ id: "b1", color: "blue" as const, cell: "T/11" }], movingPath };

      expect(sceneOf({ ...base, animatingTokenId: "b1", reducedMotion: true }).glide).toBeNull();
      expect(sceneOf({ ...base, animatingTokenId: "r1" }).glide).toBeNull();
    });
  });

  it("turns the board so the local seat's arm points to the bottom", () => {
    for (const seat of [1, 2, 3, 4]) {
      const scene = sceneOf({
        localSeat: seat,
        tokens: [{ id: "t", color: "blue", cell: `H/${seat}/1` }],
      });
      const token = scene.tokens[0]!;

      expect(token.cx).toBeCloseTo(scene.half, 5);
      expect(token.cy).toBeGreaterThan(scene.half);
    }
  });

  it("measures centers from the top-left corner of the board", () => {
    const scene = sceneOf({ tokens: [{ id: "t", color: "blue", cell: "T/8" }] });
    const { x, y } = centerOf(scene, "T/8");

    expect(scene.tokens[0]).toMatchObject({ cx: x + scene.half, cy: y + scene.half });
  });
});
