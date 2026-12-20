/**
 * Token sprites: each (color, legal, flash) token is drawn once into an
 * offscreen canvas at device pixels, then every frame is a `drawImage`. A
 * sprite is the contact shadow, the halo (legal tokens only) and the disc,
 * centered on the token's center. The flash variant of a legal sprite lights
 * up the disc's inner circle; the halo, rings, lift and shadow stay the same.
 */

export type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;
export type MakeCanvas = (width: number, height: number) => SpriteCanvas;

export interface Sprite {
  image: SpriteCanvas;
  /** Side of the square image in board units. */
  size: number;
  /** Device pixels per board unit, to snap the image to the pixel grid. */
  pxPerUnit: number;
}

export interface SpriteCache {
  /** Set the scale and shadow color of new sprites; drops the old ones if they changed. */
  configure(pxPerUnit: number, shadow: string): void;
  /** `flash` only changes a legal sprite. */
  get(color: string, edge: string, legal: boolean, flash?: boolean): Sprite;
  clear(): void;
}

/** Wide enough for the halo (radius 0.6) and the legal lift. */
const SPRITE_UNITS = 1.4;
/** The disc is inset 17% of the one-unit token box. */
const DISC_RADIUS = 0.33;
const HALO_RADIUS = 0.6;

/** `#rrggbb` with an alpha, as a canvas color. */
function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** `#rrggbb` mixed toward white by `amount` (0 to 1), as a canvas color. */
function lighten(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

/** A CSS-like gradient with hard bands: `[from, to, color]` as fractions of the radius. */
function ringGradient(
  ctx: CanvasRenderingContext2D,
  radius: number,
  bands: [number, number, string][],
  end: string,
) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  g.addColorStop(0, bands[0]![2]);
  for (const [from, to, color] of bands) {
    g.addColorStop(from, color);
    g.addColorStop(to, color);
  }
  g.addColorStop(1, end);
  return g;
}

function disc(
  ctx: CanvasRenderingContext2D,
  y: number,
  radius: number,
  fill: CanvasGradient | string,
) {
  ctx.beginPath();
  ctx.arc(0, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  color: string,
  edge: string,
  legal: boolean,
  flash: boolean,
  shadow: string,
) {
  const diameter = DISC_RADIUS * 2;
  // Legal tokens are lifted a little, with a longer shadow.
  disc(ctx, diameter * (legal ? 0.18 : 0.1), DISC_RADIUS, shadow);

  if (legal) {
    const tint = withAlpha(color, 0.2);
    disc(
      ctx,
      0,
      HALO_RADIUS,
      ringGradient(
        ctx,
        HALO_RADIUS,
        [
          [0, 0.8, tint],
          [0.81, 0.92, color],
          [0.93, 0.95, tint],
          [0.96, 0.99, "rgba(255, 255, 255, 0.9)"],
        ],
        "rgba(255, 255, 255, 0)",
      ),
    );
  }

  disc(
    ctx,
    legal ? -diameter * 0.05 : 0,
    DISC_RADIUS,
    ringGradient(
      ctx,
      DISC_RADIUS,
      [
        [0, 0.52, flash ? lighten(color, 0.6) : color],
        [0.54, 0.66, "rgba(255, 255, 255, 0.88)"],
        [0.68, 0.88, color],
        [0.9, 0.99, edge],
      ],
      withAlpha(edge, 0),
    ),
  );
}

export function createSpriteCache(makeCanvas: MakeCanvas): SpriteCache {
  const sprites = new Map<string, Sprite>();
  let pxPerUnit = 1;
  let shadow = "";

  return {
    configure(nextPxPerUnit, nextShadow) {
      if (nextPxPerUnit === pxPerUnit && nextShadow === shadow) return;
      sprites.clear();
      pxPerUnit = nextPxPerUnit;
      shadow = nextShadow;
    },

    get(color, edge, legal, flash = false) {
      const key = `${color}|${edge}|${legal}|${legal && flash}`;
      let sprite = sprites.get(key);
      if (!sprite) {
        // Even, so the token's center sits on a pixel corner.
        const px = 2 * Math.ceil((SPRITE_UNITS * pxPerUnit) / 2);
        const image = makeCanvas(px, px);
        const ctx = image.getContext("2d") as CanvasRenderingContext2D | null;
        if (ctx) {
          ctx.translate(px / 2, px / 2);
          ctx.scale(pxPerUnit, pxPerUnit);
          drawSprite(ctx, color, edge, legal, legal && flash, shadow);
        }
        sprite = { image, size: px / pxPerUnit, pxPerUnit };
        sprites.set(key, sprite);
      }
      return sprite;
    },

    clear() {
      sprites.clear();
    },
  };
}
