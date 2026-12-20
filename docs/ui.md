# UI

The look and feel of the client: the "Grove" design, design tokens, theming,
components, the match layout, languages, sound and the performance rules. All
paths are under `apps/client/src/`. Why the design and the performance rules
are what they are: [decisions/0007](decisions/0007-grove-design-compositor-only-motion.md).

## Design language — "Grove"

A calm garden game. The board is a porcelain tray on glass over a drawn
landscape of soft hills and round trees. Light theme is "morning haze", dark
theme is "night grove". Polish comes from material, depth, exact type and
restraint, not from effects.

Rules:

- Components use **semantic tokens only** (`text-text-primary`, `bg-glass`,
  `border-border`, `bg-accent`…). Never a hex value, never a primitive.
- No `dark:` variants in markup and no color logic in JS. The theme flip
  happens in CSS.
- **Materials show hierarchy.** `glass` (light) for plates, rows and quiet
  buttons; `glass-strong` for sheets, bars and popovers. A light glass never
  sits on another light glass.
- **No `backdrop-filter`.** Glass is a translucent fill. See
  [Performance](#performance).
- **Concentric radii:** sheet 30 → card 24 → plate 18 → field 14 px. Buttons
  and pills are fully round.
- **One accent** (deep green; light green in dark). Bright colors are for
  **players** (tokens, seats) and status (danger, warning, success) only.
- Press feedback is `scale(.97)` on pointer-down. Hover effects only under
  `(hover: hover) and (pointer: fine)`.

## Tokens

Defined in [styles/main.css](../apps/client/src/styles/main.css) with Tailwind
v4 `@theme` (no `tailwind.config.js`). Two layers:

1. **Primitives** in `:root` — `--color-grove-*`. Only the semantic layer reads
   them. `html[data-theme="dark"]` remaps the primitives.
2. **Semantic tokens** in `@theme` — role-named; these make the utilities.

| Semantic token                   | Light                             | Dark                              | Use                         |
| -------------------------------- | --------------------------------- | --------------------------------- | --------------------------- |
| `text-primary`                   | `#14210e`                         | `#e8ede1`                         | Main text                   |
| `text-muted` / `text-faint`      | `#4d5a43` / `#6a7660`             | `#a9b39e` / `#8b967f`             | Secondary text              |
| `glass`                          | `rgba(250,252,246,.8)`            | `rgba(24,32,22,.84)`              | Plates, rows, quiet buttons |
| `glass-strong`                   | `rgba(252,253,249,.92)`           | `rgba(30,39,27,.94)`              | Sheets, bars, popovers      |
| `surface`                        | `#fbfcf7`                         | `#1e271b`                         | Solid panel (rings, cuts)   |
| `fill` / `fill-2`                | ink at 5 % / 9 %                  | ink at 6 % / 11 %                 | Fields, tracks, pips        |
| `border`                         | ink at 12 %                       | ink at 12 %                       | Hairlines                   |
| `accent` / `on-accent`           | `#1f3a14` / `#f6faee`             | `#a8d48c` / `#0f1e09`             | Primary button, focus, on   |
| `success` / `warning` / `danger` | `#2c7a3a` / `#8a5a00` / `#b42d2d` | `#86d394` / `#f1c96a` / `#ff8a80` | Status (with `-soft` fills) |

Board, dice and landscape colors have their own variables (`--board-*`,
`--dice-*`, `--sky-*`, `--hill-*`); the SVGs read them with `var()`, so they
flip with the theme.

Utilities: `glass`, `glass-strong`, `tnum` (tabular numbers), `label-caps`
(small caps label), `press` (press feedback).

Other scales:

- **Type** (size / tracking): `caption` 12 / +0.008em, `body-sm` 14,
  `body` 16 / −0.008em, `title` 20 / −0.014em, `heading` 28 / −0.022em,
  `display` 40 / −0.032em, `hero` 56 / −0.045em (Home title only). Weight
  carries the hierarchy (520 / 620 / 660). Every number uses `tnum`.
- **Motion:** `--ease-out: cubic-bezier(.23,1,.32,1)`,
  `--ease-in-out: cubic-bezier(.77,0,.175,1)`.

## Player colors

Fixed hex values in
[entities/game/board-geometry.ts](../apps/client/src/entities/game/board-geometry.ts)
(`playerColorHex` base, `playerColorEdge` rim). They do not change with the
theme.

| Color  | Base      | Edge      |
| ------ | --------- | --------- |
| red    | `#e5484d` | `#a8262b` |
| blue   | `#3b78f2` | `#1e4fb3` |
| green  | `#2e9f5b` | `#18703a` |
| yellow | `#f2b200` | `#a87700` |
| purple | `#8e4ec6` | `#5e2c8e` |
| orange | `#f46a1f` | `#b0430a` |
| cyan   | `#0aa2bd` | `#056f82` |
| pink   | `#e13d84` | `#a21e59` |

## Typography

- **DM Sans Variable** with the optical-size axis
  (`font-optical-sizing: auto`), self-hosted through `@fontsource` (no request
  to Google Fonts).
- **Vazirmatn Variable** for Persian (`[lang="fa"]` swaps `--font-sans`).

## Components

Shared primitives in [shared/ui/](../apps/client/src/shared/ui/), exported from
`index.ts`:

| Component                                      | Notes                                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DButton`                                      | `variant="primary"` (accent, default), `"quiet"` (glass) or `"ok"` (soft success). Classes in `styles/button.css`; `d-btn--icon` is the round 44 px icon button. |
| `DCard`                                        | Glass card; `strong` for the strong glass.                                                                                                                       |
| `DInput`                                       | Text field on `fill`.                                                                                                                                            |
| `DPill`                                        | Small label chip.                                                                                                                                                |
| `AppHeader`                                    | Top bar on Room, Post-game, About, How to play. Home and Match draw their own.                                                                                   |
| `ThemeSelect`, `SoundToggle`, `SettingsButton` | Round icon buttons; `SettingsButton` opens the Settings popover (sound on/off, sound pack).                                                                      |
| `LocaleSelect`                                 | Glass pill (globe + code) over an invisible native `<select>`.                                                                                                   |
| `PlayerNameButton`                             | Avatar chip; opens an anchored popover.                                                                                                                          |

Primitives take their text from props or slots. Translate at the call site, not
inside the primitive.

## Match layout

[pages/MatchPage.vue](../apps/client/src/pages/MatchPage.vue), one screen, no
scroll:

- **Phone (portrait):** top bar (leave, sound, theme) → opponents strip → board
  → bottom sheet. The sheet holds the status text, my plate and my die
  (76 px, in thumb reach). The status text is only the title (there is no hint line), so
  the sheet height and the board do not change between turns unless a long
  title wraps in some languages. On my turn the sheet gets a 2 px
  border in my seat color (an overlay that fades in). With more than 3
  opponents the strip uses dense plates.
- **Wide** (`min-width: 640px` and `min-aspect-ratio: 5/4`): the board column is
  as large as the height allows; opponents sit in rails on both sides in turn
  order; the sheet sits at the bottom of the end rail. On short landscape
  screens (`max-height: 560px`) all opponents go in the start rail. The sheet
  is a size container: narrower than 280 px (a thin rail), the die moves
  under my plate so it never covers my name.
- **Dice:** the active player's die is in their own section. My die always
  stays in my sheet and shows my last number; off my turn it is faded and a
  little smaller (opacity and scale only). Another player's die sits on their
  plate during their turn (36 px, 28 px dense, 40 px in a rail) and starts on
  the default face. On the phone strip that plate hides its pips and shows the
  name only if it fits whole; the status line names the player. Only the active
  seat's die throws, so a throw and its sound play once.
- **Seat plate** ([SeatPlate.vue](../apps/client/src/features/match/SeatPlate.vue)):
  avatar in the seat color (robot icon for bots), name, connection dot, "Away"
  pill, tokens home as 4 pips (the `n/4` count is for screen readers only),
  and the turn timer ring on the active plate.
- **Turn timer** ([TurnTimer.vue](../apps/client/src/features/match/TurnTimer.vue)):
  a ring around the active avatar plus a seconds chip. Off in development (see
  [development.md](development.md#development-vs-production)).
- **Spectators** have no plate in the sheet; they see the die on the active
  player's plate.
- Grid columns follow the writing direction, so the rails and the sheet flip in
  RTL. The board does not.
- **No double-tap zoom:** every element has `touch-action: manipulation`
  (`styles/main.css`), so fast taps on the dice and tokens do not zoom the page.
  It must be on every element, not only `html`: `touch-action` does not
  inherit, and iOS Safari still zooms when only an ancestor has it. The die
  needs more (`BoardDice.vue`): its parts animate and swap under the finger, so
  they get `pointer-events: none` and the button gets `touch-action: none`.
  Pinch zoom stays on for accessibility.

## Board

[entities/game/BoardView.vue](../apps/client/src/entities/game/BoardView.vue)
only composes the parts. The engine lives in
[entities/game/board-engine/](../apps/client/src/entities/game/board-engine/)
(why: [decisions/0008](decisions/0008-canvas-board.md)):

1. **One `<canvas>`** ([BoardCanvas.vue](../apps/client/src/entities/game/BoardCanvas.vue))
   draws everything: panel (rounded square for 4 seats, circle for 5–8), path
   ribbon, rounded-square cells turned to their arm, home columns that get
   stronger toward the center, yard nests, start stars, entry chevrons, a
   center rosette with one leaf per seat, and on top the tokens, wall frames,
   stack badges and dashed "ghost" cells that show where each legal token would
   land. The static art is drawn once into a bitmap; tokens are cached sprites.
2. **Invisible buttons** ([BoardTokenButtons.vue](../apps/client/src/entities/game/BoardTokenButtons.vue))
   over the legal tokens only. They take the tap and the keyboard focus and
   carry the screen-reader label. The canvas is `aria-hidden`.

The engine files, each with one job: `scene.ts` (game data to board-unit
scene, pure), `motion.ts` (glide and tween timeline, pure), `theme.ts` (reads
`--board-*` colors once per theme change), `paint-art.ts`, `sprites.ts`,
`paint-pieces.ts` and `renderer.ts` (art bitmap, frame loop).

Cell positions and the drawing data come from `computeBoardLayout` and
`computeBoardFrame` ([board.md](board.md#screen-layout)).

## Keyboard

Shortcuts come from
[shared/lib/use-shortcuts.ts](../apps/client/src/shared/lib/use-shortcuts.ts):
`useShortcuts({ Space: …, KeyM: … })` listens on `window` while the component
is mounted.

| Key                   | Where      | Does                                                    |
| --------------------- | ---------- | ------------------------------------------------------- |
| `Shift` + `/` (`?`)   | Every page | Shows or hides the shortcuts guide                      |
| `M`                   | Every page | Sound on or off                                         |
| `T`                   | Every page | Next theme (system → light → dark)                      |
| `Esc`                 | Every page | Closes the guide or a popover (the browser does it)     |
| `Space`               | Match      | Rolls my die, when I may roll                           |
| `←` `→` (and `↑` `↓`) | Match      | Moves the focus to the next or previous legal token     |
| `Enter` / `Space`     | Match      | Moves the focused token (the browser clicks the button) |
| `R`                   | Room       | Ready or not ready                                      |
| `C`                   | Room       | Copies the invite link                                  |
| `B`                   | Room       | Adds a robot player (owner, room not full)              |
| `S`                   | Room       | Starts the game (owner, everyone ready)                 |

Rules:

- **Letters use the physical key** (`KeyboardEvent.code`), so `M` and `T` work
  on Persian, Russian and other layouts. `?` is matched by its character and
  by `Shift` + `Slash`, so it works where `?` sits on another key.
- **No shortcut while typing** in a text field, with `Ctrl`, `Alt` or `Meta`
  held, or on a held key's repeats. `Shift` counts only for `?`.
- **A handler that returns `false` leaves the key to the browser.** `Space`
  rolls only when I may roll; at other times a focused token button takes it.
  The room keys follow the same rules as their buttons and do nothing otherwise.
- **`shortcutsGuideOpen` is the guide's switch.** `Shift` + `/` and the
  Settings row set it, and the dialog follows it. While it is true, the other
  shortcuts wait.
- `Space` calls the die's exposed `roll()`, the same path as a tap, so the die
  shakes at once. The arrows call `BoardView`'s `focusToken()`. The board never
  mirrors, so the arrows do not flip in RTL.
- The guide is [app/ShortcutsGuide.vue](../apps/client/src/app/ShortcutsGuide.vue),
  a native modal `<dialog>` in `App.vue`. It also owns `M` and `T`. Its list
  is written by hand: a new shortcut goes in the guide too.
- **Settings has a "Keyboard shortcuts" row** that opens the guide. It shows
  only under `(hover: hover) and (pointer: fine)`: a touch screen has no keys.
- Key caps are `<kbd>`, styled once in `styles/main.css`.

## Theme

[shared/lib/use-theme.ts](../apps/client/src/shared/lib/use-theme.ts):
the choice is `system` | `light` | `dark`, saved in `localStorage["ludo:theme"]`.
The resolved theme goes on `<html data-theme>`, and `main.css` remaps the
primitives under `html[data-theme="dark"]`. It is applied before mount, so
there is no flash. `prefers-reduced-transparency` makes the glass solid.

## Background

[app/AppBackground.vue](../apps/client/src/app/AppBackground.vue) draws the
landscape in SVG: sky gradient, sun (moon in dark), four hill layers and rows
of round trees. No image downloads. It sits on its own compositor layer, so
nothing above it repaints it.

The app registers no service worker. `public/sw.js` is a retired worker that
deletes the old background-image cache and unregisters itself on browsers that
still have it (see [roadmap.md](roadmap.md)).

## Languages (i18n)

vue-i18n 11, Composition API (`legacy: false`). Files in
[shared/i18n/](../apps/client/src/shared/i18n/).

- **15 locales:** en, fa, ar, de, es, fr, hi, it, ja, ko, nl, pt, ru, tr, zh.
  `en.json` is the reference key set; `en` is the fallback.
- Start locale: saved choice (`localStorage["ludo:locale"]`) → browser language
  → `en`.
- `setLocale` updates `<html lang>` and `<html dir>`. **RTL:** `fa`, `ar`.
- Keys are grouped by area: `common`, `nav`, `home`, `playerName`, `room`,
  `match`, `spectator`, `connection`, `postgame`, `colors`, `about`, `howto`,
  `shortcuts`.
- In components use `useI18n().t`; in plain `.ts` modules use `i18n.global.t`.
- Server error codes stay English codes; the client maps them to text.

RTL rules:

- Use logical utilities: `ms-/me-`, `ps-/pe-`, `start-/end-`, `text-start`,
  `rounded-s/e`. Use the `rtl:` variant for transforms and the rest.
- The **board must not mirror**. Its canvas and its buttons use fixed
  coordinates in board units, so `dir` does not move cells — keep it that way. The timer ring does not mirror either.
- Keep IDs and dev controls `dir="ltr"`. Use Latin digits for room IDs.
- User text (player names) gets `dir="auto"` (or `<bdi>` inside a sentence), so
  a Latin name in a Persian page, or the reverse, keeps its own direction.
- Translations do not need to avoid a leading digit, Latin word or
  placeholder: `<html dir>` sets the paragraph direction, so the text shows in
  the right order.

**Add a language:** add `locales/<code>.json` with every key from `en.json`,
import it and add the code to `SUPPORTED_LOCALES` in `index.ts`, add it to
`RTL_LOCALES` in `useLocale.ts` if it is right-to-left, and add its name to
`LocaleSelect.vue`.

## Sound

[shared/lib/use-sound.ts](../apps/client/src/shared/lib/use-sound.ts) plays 10
short effects: dice roll, token select, token land (once per move, when the
token arrives), my turn (only when the turn comes to you from another seat),
three captures, game start, win and game over. The capture sound depends on who
you are in it ([features/match/capture-cue.ts](../apps/client/src/features/match/capture-cue.ts)):
joyful when you captured, sad when your token was sent home, a surprised "wow"
when two other players meet or you are a spectator. Turn changes of other players
and rolls with no move are silent on purpose.

**Sound packs.** Every sound exists in four packs, all made from real CC0
recordings (Freesound), no synthesis:

| Pack                  | Feeling                                                        |
| --------------------- | -------------------------------------------------------------- |
| `cinematic` (default) | Heavy die on wood, chess pieces, concert harp, cellos, violins |
| `warm-cozy`           | Wooden table and a home upright piano, no digital effects      |
| `playful`             | Plastic dice, pizzicato strings, handbells, a small cheer      |
| `garden`              | Go stones, water drops, bamboo chimes, one blackbird           |

The player picks one in **Settings** (`SettingsButton`); picking plays a short
sample. Files live in `public/sounds/<pack>/<name>.ogg` (Ogg Opus, mono, 48 kHz)
and only the chosen pack loads: all its files are fetched and decoded at app
start, and again after a pack switch. Choice and mute are saved in
`localStorage["ludo:sound-pack"]` and `["ludo:sound-muted"]`.

**Engine.** Web Audio, one `AudioContext` on the "playback" audio session (see
the warning below). The context starts in a user gesture. It is closed when the
page hides, when iOS interrupts it, or when the game is muted; the next tap makes
a fresh one. (iOS can leave a context that lived through a lock or an app switch
silent until the tab is closed.) `playSound`
returns `audibleAt`, the `performance.now()` time when the sound reaches the
speaker.

**Dice sound.** `BoardDice` plays it (not `MatchPage`), because the sound is the
clock of the throw. The throw's Web Animations get `startTime = audibleAt`, so
each bounce falls on its impact. If the sound is not ready within 150 ms (still
loading), the throw starts without waiting. Another player's die (on their
plate) plays the same file as if from across the table: `playSound(name,
{ distant: true })` puts a 1.8 kHz low-pass and a 0.45 gain on it. My own die
plays at full volume. No delay or reverb, so the sound still starts on
`audibleAt`.

Each pack's sources are in `sfx/packs/<pack>/` (patches, trimmed recordings,
credits); [sfx/SOUND_STYLE.md](../sfx/SOUND_STYLE.md) has the rules, the
loudness ladder (the same in every pack) and why each event does or does not
play a sound. The balance lives in the files, so they play at volume 1 (only
the distant dice sound above is turned down in code).

> ⚠️ Keep the **"playback" audio session** set before the context starts:
> without it the iPhone silent switch mutes all game sounds. Do not go back to
> `<audio>` elements: they never tell when their sound is heard, so motion
> cannot match it. See
> [decisions/0009](decisions/0009-web-audio-on-the-playback-session.md).

## Animation

Token and dice motion follow the server messages, timed by `TIMINGS`
([gameplay.md §10](gameplay.md#10-timing-constants)). `tokenStep` is both the
delay between hops and the glide's time per cell, so the glide ends with the
last hop and its land sound. Change it in `TIMINGS` only.

| What        | Motion                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Token glide | One canvas run over the whole path, `TIMINGS.tokenStep` per cell, soft start and stop, round corners |
| Legal token | Static lift and shadow; the inner circle flashes in steps for 3 s when the set changes               |
| Dice shake  | After my tap, until `rolled`: face strip and ±8° rattle step together every 75 ms                    |
| Dice throw  | One Web Animation, `TIMINGS.diceReveal` long (see below), then a 180 ms settle pop                   |
| Dice ready  | Static ring in the seat color                                                                        |
| Turn timer  | Two half-disc covers turn in one-second steps, with the seconds chip                                 |
| Toast       | `translateY(-120%) → 0`, 400 ms ease-out, leaves the same way                                        |
| Popover     | From its trigger, `scale(.96) → 1` + opacity, 180 ms ease-out                                        |

**Dice throw** ([BoardDice.vue](../apps/client/src/features/match/BoardDice.vue),
[dice-throw.ts](../apps/client/src/features/match/dice-throw.ts)). It starts on
every `rolled` message, for every seat (also the spectators' die), when the
dice sound really starts to play (see Sound). The die is thrown up (about 22% of its size, one
turn, a little bigger), then bounces on the hit times `DICE_HITS_MS`: at each
hit it touches down and squashes, and each hop is about 0.55 times as high as
the one before. The face changes only at a hit, as if the die tipped over. A
second Web Animation jumps the face strip at the hit offsets (step easing), so
there is no timer and no re-render per face. The last hit is the landing at
`TIMINGS.diceReveal`: the real value arrives, the static face shows, and a short
pop settles the die. The sounds are built on the same hit times, so change them
only together (see [development.md](development.md)).

`prefers-reduced-motion`: tokens jump without a glide, the die does not move
and its faces still change: in slow steps while shaking, at each hit while
throwing.

## Performance

The match screen must stay smooth on old phones. Rules:

- **Animate only `transform` and `opacity`, on elements with their own layer.**
  Nothing that animates every frame may need style, layout or paint work.
- **The board is one canvas.** Tokens are not DOM nodes: a frame is one
  `drawImage` of the cached art, then the pieces. Do not add DOM or SVG
  elements to the moving board, and do not read styles per frame (colors come
  from `theme.ts`).
- **No endless loops, and no long smooth animations.** A compositor-only
  animation still makes the GPU draw a frame on every vsync. Cues (legal-token lift, dice
  ring) are static; the timer ring and its seconds chip step once per second;
  the dice shake and face strip step every 75 ms, so the GPU draws only when
  something changes. The dice throw is the one short smooth exception: it runs
  once, for `TIMINGS.diceReveal`, then stops.
  The other exception: the legal-token inner circle flashes in steps
  (`TIMINGS.legalFlashStep`, 2 per second) for `TIMINGS.legalFlashDuration`
  after the legal set changes, then holds still. It runs on one timeout per
  step, not a frame loop, repaints only the legal tokens' rectangle, and is off
  under reduced motion
  ([decisions/0008](decisions/0008-canvas-board.md#legal-token-flash)).
- **Draw only while something moves.** The frame loop runs during a glide or
  a tween; when idle, a change draws once. The glide walks the whole path in
  one run; the moving token's state changes once, at the last hop, so the
  board does not rebuild its scene per hop. A moving frame repaints
  only the rectangle around the moved tokens.
- **No permanent layers.** No `will-change` on tokens, dice or timer: running
  animations get a layer by themselves, and every idle layer makes each frame's
  layer-tree update slower.
- **No `backdrop-filter`, no `filter` on anything that moves.** Depth comes
  from static shadows and drawn edges.
- **Static art is a bitmap.** It depends only on board size, seat colors,
  rotation, canvas size and theme; a token hop must not redraw it.
- Measure with the benchmark in
  [development.md](development.md#performance-benchmark).

## Local storage keys

| Key                         | Store          | Holds                                  |
| --------------------------- | -------------- | -------------------------------------- |
| `ludo_token`, `ludo_player` | sessionStorage | Guest JWT and player ID (per tab).     |
| `ludo:player-name`          | localStorage   | Display name (`player_xxxxx` default). |
| `ludo:locale`               | localStorage   | Language.                              |
| `ludo:theme`                | localStorage   | Theme choice.                          |
| `ludo:sound-muted`          | localStorage   | `"1"` when muted.                      |
