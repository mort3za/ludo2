# 0007 — "Grove" design with compositor-only motion

- **Status:** accepted (2026-12-19)

## Context

The first client design was a flat green "Adaline" style with photo
backgrounds, a circle-cell SVG board, a tiny dice in the board center, a bare
turn countdown and no player names on the match screen. Three full redesign
directions were mocked up; the calm "Grove" direction was chosen (porcelain
board on glass over a drawn landscape, light "morning haze" and dark "night
grove" themes).

The same change had to make the match screen much cheaper to run. The
benchmark ([development.md](../development.md#performance-benchmark)) showed
where the old client spent its time:

- **Endless animations while waiting.** The legal-token pulse (a `scale` loop),
  the floating dice and the pulsing bot dot ran forever, so the compositor drew
  120 frames per second during a whole "your turn" wait — most of the idle
  CPU, and it keeps a phone's GPU awake.
- **Smooth animations where steps would do.** The dice tumbled smoothly and
  changed its face from JavaScript every 75 ms (a re-render and a repaint per
  face), so the screen drew almost all the time during play.
- **One main-thread frame per token hop**, plus a 10 Hz timer re-render, a
  `drop-shadow` filter on the moving dice, and tokens drawn as SVG children,
  which WebKit (every iOS browser) does not reliably composite.

## Decision

1. **Grove design** (tokens, components and layouts in [ui.md](../ui.md)):
   seat plates with names and the timer ring, a large dice in a bottom sheet,
   side rails on wide screens, a drawn SVG landscape instead of photos.
2. **Only `transform` and `opacity` animate, on elements with their own
   compositor layer.** Nothing that moves needs style, layout or paint work
   per frame.
3. _(Superseded by [0008](0008-canvas-board.md).)_ **The board is two layers.** `BoardArt` is a static SVG that renders once
   per game. Tokens, walls, stack badges and landing ghosts are HTML elements
   above it, each a one-unit box placed with `translate(x·100%, y·100%)`.
4. **No endless loops and no long smooth animations.** Even a compositor-only
   animation makes the GPU draw every vsync. Cues (legal-token halo, dice
   ring) are static (the legal-token cue may flash in steps for a fixed short
   time, see [0008](0008-canvas-board.md)). The turn timer ring (two rotating half-disc covers) steps
   once per second, together with its seconds chip. The dice shake and its
   face strip step together every 75 ms. The dice throw is a second short,
   one-shot smooth animation (transform only, `TIMINGS.diceReveal` long, hits
   from `DICE_HITS_MS`, in step with the dice sound). The token glide is the
   other smooth one.
5. _(Superseded by [0008](0008-canvas-board.md).)_ **One animation per move.** The moving token is pinned to its destination
   and glides along its whole path in one Web Animation; the per-hop state
   updates (still needed for sounds and stack badges) change nothing in the
   DOM. No permanent `will-change` layers.
6. **No `backdrop-filter` and no `filter` on moving elements.** Glass is a
   translucent fill; depth comes from static shadows and drawn edges.
7. **No photo backgrounds, no service worker.** The old worker only cached the
   photos; a retired `sw.js` cleans up old installs.

## Consequences

- The frosted look has no real blur. Over the soft landscape a translucent
  fill reads almost the same; `prefers-reduced-transparency` makes it solid.
- Anything new on the match screen must follow rules 2–6. Check with the
  performance benchmark ([development.md](../development.md#performance-benchmark)).
- Board text (stack counts) lives in small SVGs inside the HTML layer, so it
  stays upright without counter-rotation.
- Seat colors and every cell ID are unchanged; only display code moved.
