# 0008 — One Canvas 2D board

- **Status:** accepted (2026-12-19)

## Context

[0007](0007-grove-design-compositor-only-motion.md) moved the tokens out of the
SVG into HTML elements, so the compositor could move them. Real iPhones still
lag badly during token animations. A board of about 100 SVG shapes, up to 16
HTML tokens with gradients, and a Web Animation per move still costs WebKit
too much layer and paint work.

## Decision

1. **The board is one `<canvas>` (Canvas 2D).** Panel, cells, home columns,
   nests and the rosette are drawn once into an offscreen **art bitmap**. It is
   redrawn only when the board size, rotation, seat colors, canvas size or
   theme change.
2. **Tokens are pre-rendered sprites.** Each (color, legal) pair is drawn once
   into an offscreen canvas at device pixels. A frame is `clearRect`, one
   `drawImage` of the art, then ghosts, walls, token sprites and stack badges.
   Only one compositor layer holds the whole board.
3. **Frames run only while something moves.** A `requestAnimationFrame` loop
   runs during a glide or a tween. When idle, a change draws once. No endless
   loop. A frame that only advances motion repaints just the rectangle around
   the tokens that moved (clipped). A scene that changes what is drawn (token
   set, colors, legal flags, draw order, ghosts, walls, badges, board), a
   theme or a size repaints all. A scene that only moves tokens does not: when
   the state changed on every hop, a full repaint per hop made the glide
   stutter on iPhones. The state now changes once per move, at the last hop
   (the glide does not need the cells between). Frames read the
   `requestAnimationFrame` timestamp, so motion advances in even steps however
   late in the frame the code runs.
4. **Motion is a pure timeline.** A glide walks the whole path in one run
   (`path.length * TIMINGS.tokenStep`); any other change of a token's resting
   spot is a tween of `TIMINGS.tokenStep` from where it is drawn. Both speed up
   over the first half cell, slow down over the last half cell and keep one
   speed between, so the total time (and the land sound) does not change. At a
   turn of the path the token follows a quadratic curve between the middles of
   the two cells' legs, so it never changes direction at once; a straight run
   stays straight. A glide starts at an absolute time (`MovingPath.startAt`,
   the `moved` message's arrival plus one frame), the same clock as the hop
   timers, the land sound and the end of the move hold. Timed from when the
   canvas first saw the scene, it ended 10–30 ms after them on a phone, so
   the next turn's update froze its last frames and the token jumped onto its
   cell.
   This replaces the CSS transition and the Web Animation.
5. **Input and accessibility stay in the DOM.** Invisible buttons sit over the
   legal tokens only. They carry the label, focus ring, tab order and tap area.
6. **The engine is split by concern** in `entities/game/board-engine/`:
   scene (pure), motion (pure), theme, art, sprites, pieces and renderer. Only
   the `.vue` files use Vue; only `renderer.ts` and `theme.ts` touch the DOM.

This supersedes points 3 and 5 of 0007. The rest of 0007 still holds.

## Legal-token flash

When the set of legal tokens changes, their inner circles flash, then hold still:

- **Stepped.** The legal sprite switches between its normal and a "flash"
  variant (the disc's inner circle mixed 60% toward white; rings, lift and
  shadow unchanged). Legal tokens have no halo, so nothing is drawn outside
  the token. `TIMINGS.legalFlashStep` per step, starting "on": 2 flashes per
  second, under the WCAG 2.3.1 limit of 3.
- **Timeout-driven, no loop.** `flash.ts` is a pure timeline. While it runs and
  nothing moves, the renderer sets one `setTimeout` to the next step, then draws
  one frame. A step repaints only the rectangle around the legal tokens.
- **Stops by itself** after `TIMINGS.legalFlashDuration`, so the GPU rests while
  the player thinks. It restarts only when the legal set changes.
- **Off under reduced motion.**

## Consequences

- The main thread repaints a small rectangle every frame during a move, instead
  of the compositor moving layers. It is measured with the benchmark
  ([development.md](../development.md#performance-benchmark)).
- Theme colors are read once per theme or language change into a plain object;
  no frame reads a style. A new `--board-*` color needs a line in `theme.ts`.
- Canvas text cannot use `font-variant-numeric`; stack counts are one digit.
- Tokens and walls are no longer DOM nodes: tests check the scene and the
  buttons, not the drawing.
