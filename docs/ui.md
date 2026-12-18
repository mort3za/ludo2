# UI

The look and feel of the client: design tokens, theming, components, languages,
sound and backgrounds. All paths are under `apps/client/src/`.

## Design language

Calm and natural: a nearly monochrome, slightly green palette, one dark-green
accent for interactive states, flat surfaces, thin borders, no heavy shadows.
The base came from the "Adaline" style on
[refero.design](https://styles.refero.design/style/312423bf-72ea-42fb-b8f5-ab0104e778f3)
and was adapted for a game: light and dark themes, a board, and bright player
colors.

Rules:

- Components use **semantic tokens only** (`text-text-primary`, `bg-surface`,
  `border-border`, `bg-accent`…). Never a hex value, never a primitive.
- No `dark:` variants in markup and no color logic in JS. The theme flip
  happens in CSS.
- Boxed surfaces (cards, inputs, popovers, dialogs) use `rounded-card` (8 px).
  Buttons and pills use `rounded-pill`.
- Bright colors are for **players** (tokens, seats) and status (danger, warning,
  success) only.

## Tokens

Defined in [styles/main.css](../apps/client/src/styles/main.css) with Tailwind
v4 `@theme` (no `tailwind.config.js`). Two layers:

1. **Primitives** in `:root` — raw, appearance-named colors such as
   `--color-canvas-ice` or `--color-night-card`. Only the semantic layer uses
   them.
2. **Semantic tokens** in `@theme` — role-named; these make the utilities.

| Semantic token            | Light                 | Dark                  | Use                            |
| ------------------------- | --------------------- | --------------------- | ------------------------------ |
| `text-primary`            | `#16230f`             | `#e7ece0`             | Main text                      |
| `text-muted`              | `#5f6b54`             | `#99a48d`             | Secondary text                 |
| `text-inverse`            | `#fbfdf6`             | `#16230f`             | Text on inverse surfaces       |
| `surface`, `surface-card` | `#ffffff`             | `#1c2117`             | Cards, panels                  |
| `surface-muted`           | `#e8eedd`             | `#242a1e`             | Quiet fills                    |
| `surface-inverse`         | `#49513f`             | `#e7ece0`             | Inverse chips                  |
| `border`                  | `#c5ccb6`             | `#353d2d`             | Borders, dividers              |
| `accent`, `focus`         | `#203b14`             | `#5b8a45`             | Primary buttons, focus, active |
| `on-accent`               | `#fbfdf6`             | `#e7ece0`             | Text on accent                 |
| `danger` / `success`      | `#d64545` / `#2f9e44` | `#f06565` / `#51cf66` | Status                         |
| `warning`                 | `#f5c518`             | same                  | Status                         |

Board and dice surfaces have their own variables (`--color-board-cell`,
`--color-dice-face-top`, …) that the SVG reads with `var()`; they flip with the
theme too.

Other scales:

- **Type:** `caption` 12, `body-sm` 14, `body` 18, `body-lg` 47, `heading-sm` 53 (px).
- **Spacing:** 8 px base — `2`=8, `4`=16, `6`=24, `8`=32, `10`=40, `12`=48,
  `16`=64, `32`=128, `40`=160.
- **Radius:** `sm`/`card` 8 px, `pill` 999 px.
- **Layout:** `--header-height` 36 px; `--board-width` fits the square board to
  both viewport width and height.

## Player colors

Token and seat colors are fixed hex values in
[entities/game/board-geometry.ts](../apps/client/src/entities/game/board-geometry.ts)
(`playerColorHex`): blue `#3b82f6`, red `#ef4444`, green `#22c55e`, yellow
`#eab308`, purple `#a855f7`, orange `#f97316`, cyan `#06b6d4`, pink `#ec4899`.
They do not change with the theme.

## Typography

- **DM Sans Variable** for all text, self-hosted through `@fontsource` (no
  request to Google Fonts).
- **Vazirmatn Variable** for Persian (`[lang="fa"]` swaps `--font-sans`).
- `akkurat` and `fragmentMono` are listed first in the font stacks but are not
  bundled, so they only apply if the visitor has them installed.

## Components

Shared primitives in [shared/ui/](../apps/client/src/shared/ui/), exported from
`index.ts`:

| Component                                         | Notes                                                                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DButton`                                         | `variant="primary"` (filled accent pill, default) or `"ghost"` (outlined). Classes in `styles/button.css`; also `d-btn--tertiary`, `d-btn--circle`. |
| `DCard`                                           | Card surface.                                                                                                                                       |
| `DInput`                                          | Text input.                                                                                                                                         |
| `DPill`                                           | Small label chip.                                                                                                                                   |
| `AppHeader`                                       | Top bar on inner pages.                                                                                                                             |
| `ThemeSelect`, `LocaleSelect`, `PlayerNameButton` | Header controls.                                                                                                                                    |

Primitives take their text from props or slots. Translate at the call site, not
inside the primitive.

## Theme

[shared/lib/use-theme.ts](../apps/client/src/shared/lib/use-theme.ts):
the choice is `system` | `light` | `dark`, saved in `localStorage["ludo:theme"]`.
The resolved theme goes on `<html data-theme>`, and `main.css` remaps the
semantic tokens under `html[data-theme="dark"]`. It is applied before mount, so
there is no flash.

## Backgrounds

[app/AppBackground.vue](../apps/client/src/app/AppBackground.vue) draws a
full-screen picture: **sunset** for light, **night** for dark, each in landscape
and mobile crops, in AVIF / WebP / JPEG at several widths
(`assets/bg/`). It follows the app theme, not only the OS setting. The service
worker [public/sw.js](../apps/client/public/sw.js) caches these images
cache-first (production only). It caches nothing else.

## Languages (i18n)

vue-i18n 11, Composition API (`legacy: false`). Files in
[shared/i18n/](../apps/client/src/shared/i18n/).

- **15 locales:** en, fa, ar, de, es, fr, hi, it, ja, ko, nl, pt, ru, tr, zh.
  `en.json` is the reference key set; `en` is the fallback.
- Start locale: saved choice (`localStorage["ludo:locale"]`) → browser language
  → `en`.
- `setLocale` updates `<html lang>` and `<html dir>`. **RTL:** `fa`, `ar`.
- Keys are grouped by area: `common`, `nav`, `home`, `playerName`, `room`,
  `match`, `spectator`, `connection`, `postgame`, `colors`, `about`, `howto`.
- In components use `useI18n().t`; in plain `.ts` modules use `i18n.global.t`.
- Server error codes stay English codes; the client maps them to text.

RTL rules:

- Use logical utilities: `ms-/me-`, `ps-/pe-`, `start-/end-`, `text-start`,
  `rounded-s/e`. Use the `rtl:` variant for transforms and the rest.
- The **board must not mirror**. It is an SVG with fixed coordinates, so `dir`
  does not move cells — keep it that way.
- Keep IDs and dev controls `dir="ltr"`. Use Latin digits for room IDs.

**Add a language:** add `locales/<code>.json` with every key from `en.json`,
import it and add the code to `SUPPORTED_LOCALES` in `index.ts`, add it to
`RTL_LOCALES` in `useLocale.ts` if it is right-to-left, and add its name to
`LocaleSelect.vue`.

## Sound

[shared/lib/use-sound.ts](../apps/client/src/shared/lib/use-sound.ts) plays 11
short `.ogg` effects from `public/sounds/` (dice, steps, turn change, my turn,
captures, start, win, game over). Mute is saved in
`localStorage["ludo:sound-muted"]`. Sounds are CC0 from Kenney (see
`public/sounds/CREDITS.txt`).

> ⚠️ Keep sounds on a **small pool of `<audio>` elements** (max 3 per sound).
> Do not move them to Web Audio: iOS silences Web Audio with the ringer switch.
> Do not create a new element per play: they are never freed, and iPhones slow
> down after a few rounds. See
> [decisions/0004](decisions/0004-pooled-audio-elements.md).

## Animation

Token and dice motion follow the server messages, timed by `TIMINGS`
([gameplay.md §10](gameplay.md#10-timing-constants)). `tokenStep` is both the
delay between hops and the CSS transition length, so the hops join into one
smooth glide. Change them together, in `TIMINGS` only.

## Local storage keys

| Key                         | Store          | Holds                                  |
| --------------------------- | -------------- | -------------------------------------- |
| `ludo_token`, `ludo_player` | sessionStorage | Guest JWT and player ID (per tab).     |
| `ludo:player-name`          | localStorage   | Display name (`player_xxxxx` default). |
| `ludo:locale`               | localStorage   | Language.                              |
| `ludo:theme`                | localStorage   | Theme choice.                          |
| `ludo:sound-muted`          | localStorage   | `"1"` when muted.                      |
