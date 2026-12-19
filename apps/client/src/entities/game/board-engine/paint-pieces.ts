/**
 * The moving parts, drawn every frame: ghosts and walls under the tokens,
 * stack badges above them. Draws only; it keeps no state. Expects board units
 * with the origin at the board's top-left corner.
 */
import type { Point, Scene, SceneMark } from "./scene";
import type { SpriteCache } from "./sprites";
import type { BoardTheme } from "./theme";

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Move to a cell's center and turn to its rounded square. */
function toCell(ctx: CanvasRenderingContext2D, mark: SceneMark) {
  ctx.translate(mark.cx, mark.cy);
  ctx.rotate(rad(mark.angle));
}

function paintGhost(ctx: CanvasRenderingContext2D, ghost: SceneMark, color: string) {
  ctx.save();
  toCell(ctx, ghost);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 0.055;
  ctx.setLineDash([0.11, 0.09]);
  ctx.beginPath();
  ctx.roundRect(-0.49, -0.49, 0.98, 0.98, 0.32);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(0, 0, 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintWall(ctx: CanvasRenderingContext2D, wall: SceneMark, color: string) {
  ctx.save();
  toCell(ctx, wall);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.roundRect(-0.47, -0.47, 0.94, 0.94, 0.3);
  ctx.stroke();
  ctx.restore();
}

function paintBadge(ctx: CanvasRenderingContext2D, at: Point, count: number, theme: BoardTheme) {
  ctx.save();
  ctx.translate(at.cx, at.cy);
  ctx.beginPath();
  ctx.roundRect(-0.23, -0.19, 0.46, 0.38, 0.19);
  ctx.fillStyle = theme.badge;
  ctx.fill();
  ctx.strokeStyle = theme.panelSolid;
  ctx.lineWidth = 0.05;
  ctx.stroke();
  // Text is drawn at 100x size under a 0.01 scale: some engines round tiny font sizes.
  ctx.scale(0.01, 0.01);
  ctx.font = `700 28px ${theme.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.badgeInk;
  ctx.fillText(String(count), 0, 10);
  ctx.restore();
}

export function paintPieces(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  positions: Map<string, Point>,
  sprites: SpriteCache,
  theme: BoardTheme,
  /** The legal tokens' flash is in its "on" step. */
  flashOn: boolean,
): void {
  for (const ghost of scene.ghosts) paintGhost(ctx, ghost, ghost.color ?? theme.ink);
  for (const wall of scene.walls) paintWall(ctx, wall, wall.color);

  for (const token of scene.tokens) {
    const at = positions.get(token.id) ?? token;
    const sprite = sprites.get(token.color, token.edge, token.legal, token.legal && flashOn);
    // On the pixel grid the sprite stays sharp; between pixels it would blur.
    const snap = (v: number) => Math.round(v * sprite.pxPerUnit) / sprite.pxPerUnit;
    ctx.drawImage(
      sprite.image,
      snap(at.cx - sprite.size / 2),
      snap(at.cy - sprite.size / 2),
      sprite.size,
      sprite.size,
    );
  }

  for (const badge of scene.badges) paintBadge(ctx, badge, badge.count, theme);
}
