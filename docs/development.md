# Development

How to run, test, release and deploy Ludo 2.

## Setup

Needs [Bun](https://bun.sh) ≥ 1.3.

```bash
bun install
bun run dev
```

`bun run dev` starts both apps:

| App    | URL                     | Command (per app)          |
| ------ | ----------------------- | -------------------------- |
| client | <http://localhost:8100> | `vite` (HMR)               |
| server | <http://localhost:8200> | `bun --watch src/index.ts` |

Open the client. Vite proxies `/auth`, `/rooms`, `/games`, `/health` and `/ws`
to the server. Ports come from
[packages/shared/src/constants/network.ts](../packages/shared/src/constants/network.ts).

The dev database is in memory, so a server restart wipes all rooms. Set
`DB_PATH=./data/ludo.db` to keep them.

## Scripts (root)

| Script             | Does                                                           |
| ------------------ | -------------------------------------------------------------- |
| `bun run dev`      | Both apps in watch mode.                                       |
| `bun run build`    | Builds every workspace that has a `build` script (the client). |
| `bun run test`     | Vitest, all three projects.                                    |
| `bun run test:e2e` | Playwright.                                                    |
| `bun run types`    | `tsc` / `vue-tsc --noEmit` in every workspace.                 |
| `bun run lint`     | oxlint.                                                        |
| `bun run format`   | oxfmt.                                                         |
| `bun run release`  | Tag and push a release (see below).                            |

**Pre-commit hook** (simple-git-hooks): lint-staged (oxfmt + oxlint on staged
files) → `bun run types` → `bun run test`. A commit fails if any of these fail.

## Development vs production

`NODE_ENV=production` switches the server; Vite's `import.meta.env.DEV/PROD`
switches the client.

| Area           | Development                                                        | Production                                                                       |
| -------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **Turn timer** | **Off.** No countdown, no skip, no kick — even with the option on. | On when the room's _Turn timer_ option is on.                                    |
| JWT secret     | Built-in dev secret is accepted.                                   | `JWT_SECRET` must be set, ≥ 32 chars, not the dev value — else the server exits. |
| Database       | `:memory:` unless `DB_PATH` is set.                                | File at `DB_PATH`; parent folder is created.                                     |
| Client serving | Vite on :8100, proxy to :8200.                                     | Server serves `STATIC_DIR` (the built SPA).                                      |
| Debug tools    | On (see below).                                                    | Refused (`debug-disabled`).                                                      |
| Rate limits    | Off: dev and e2e clients all share one IP.                         | Guest login 10/min, room create 5/min per client IP.                             |
| Undo history   | Kept (max 100 states per game).                                    | Not kept.                                                                        |
| Service worker | Not registered.                                                    | Not registered (the retired `sw.js` only cleans up old installs).                |
| WS log         | Client logs every message to the console.                          | Silent.                                                                          |

> ⚠️ **The turn timer has two gates** that must change together: the server
> ([ws/router.ts](../apps/server/src/ws/router.ts), `scheduleTurnTimeout`) and
> the client ([TurnTimer.vue](../apps/client/src/features/match/TurnTimer.vue),
> `isDev`). Change one only and the countdown and the server stop agreeing.
>
> To test the timer locally, run a production build:
> `NODE_ENV=production JWT_SECRET=<32+ chars> STATIC_DIR=apps/client/dist bun apps/server/src/index.ts`
> after `bun run build`, then open <http://localhost:8200>.

## Environment variables

| Variable       | Side   | Default            | Notes                                           |
| -------------- | ------ | ------------------ | ----------------------------------------------- |
| `NODE_ENV`     | server | unset              | `production` turns on the rows above.           |
| `JWT_SECRET`   | server | dev secret         | Required in production. `openssl rand -hex 32`. |
| `DB_PATH`      | server | `:memory:`         | SQLite file path.                               |
| `PORT`         | server | `8200`             | Listen port.                                    |
| `STATIC_DIR`   | server | unset              | Built client folder to serve.                   |
| `LOG_LEVEL`    | server | `info`             | `info`, `warn` or `error`.                      |
| `VITE_API_URL` | client | `""` (same origin) | Build-time API origin, if not same-origin.      |
| `CI`           | tests  | unset              | Makes Playwright strict (see Tests).            |

[.env.example](../.env.example) lists what Docker Compose needs.

## Debug tools (development only)

The match page shows a dev panel (`import.meta.env.DEV`) with:

- **Scenarios** — jump the live game to a test position: `home-stretch`,
  `home-jump`, `move-over-opponents`, `win-now`. Defined in
  [ws/debug-scenarios.ts](../apps/server/src/ws/debug-scenarios.ts).
- **Undo** — restore the state before the last roll or timeout.
- **Force dice** — set a seat's next roll (1–6). Six-rules still apply.

The server refuses these messages in production.

## Tests

| Kind     | Command                  | Where                        | Notes                                                                     |
| -------- | ------------------------ | ---------------------------- | ------------------------------------------------------------------------- |
| Unit     | `bun run test`           | `*.test.ts` next to the code | Vitest projects: `apps/client` (jsdom), `apps/server`, `packages/shared`. |
| One file | `bunx vitest run <path>` | —                            | —                                                                         |
| E2E      | `bun run test:e2e`       | [e2e/](../e2e/)              | Starts both dev servers if they are not running. Chromium only.           |

Playwright with `CI` set: `forbidOnly`, 2 retries, 1 worker, never reuses a
running server.

Write a failing test first (Linear issues titled `(TDD)` require it). Build
game positions with `makeState` / `seat` / `tok` from
[apps/server/src/test/make-state.ts](../apps/server/src/test/make-state.ts).

## Performance benchmark

[scripts/perf/match-perf.ts](../scripts/perf/match-perf.ts) measures the match
screen of a production build, without a game server: it serves the built
client, mocks the WebSocket with a fixed, server-paced game (4 and 8 seats),
and records two phases in headless Chromium (phone viewport, 4× CPU
throttling): **moves** (24 turns of rolls and token glides) and
**idle-my-turn** (10 s waiting for the player, with tappable tokens and the
turn timer running). It reports main-thread time, total renderer/GPU CPU from
a trace, paint counts and frame pacing, as the median of several runs.

```bash
bun run build                                     # or vite build --outDir <dir>
bun scripts/perf/match-perf.ts --dist apps/client/dist --out /tmp/perf.json --runs 3
```

Rules the numbers protect: [ui.md → Performance](ui.md#performance).

## Sounds

The sound packs are rendered from the JSON patches in
`sfx/packs/<pack>/patches/` with the
[game-sfx skill](https://github.com/GhazaGG/Game-Sound-Effect-for-Claude)
(`skills/game-sfx`). Sample layers read the trimmed CC0 recordings in
`sfx/packs/<pack>/sources/`; a pack's `prepare.sh` (if it has one) rebuilds
those cuts from the raw Freesound downloads. It needs Python 3.8+ and `ffmpeg`
with libopus on the `PATH`. Set `SKILL` to the skill's `skills/game-sfx`
folder and `PACK` to the pack name:

```bash
python3 "$SKILL/scripts/sfx.py" "sfx/packs/$PACK/patches/*.json" -o /tmp/ludo-sfx --png
for f in /tmp/ludo-sfx/*.wav; do
  ffmpeg -y -i "$f" -c:a libopus -b:a 64k -ac 1 -ar 48000 -map_metadata -1 \
    "apps/client/public/sounds/$PACK/$(basename "$f" .wav).ogg"
done
python3 "$SKILL/scripts/doctor.py" "apps/client/public/sounds/$PACK/"*.ogg   # level, clicks, peaks
```

`dice-roll.ogg` is the exception: there is no patch for it. The impacts in
every pack's file must fall on `DICE_HITS_MS`, the same times the dice animation
uses, so a script builds it from the pack's die recording (needs `bun` and
`ffmpeg` with libopus). Run it again whenever `DICE_HITS_MS` or a die source
changes:

```bash
bun scripts/sounds/build-dice-roll.ts          # build the four dice-roll.ogg files
bun scripts/sounds/build-dice-roll.ts --check  # onsets vs DICE_HITS_MS, LUFS, true peak
```

`--check` exits non-zero if a hit is more than 15 ms off or missing. It also
writes a waveform per pack to `/tmp/dice-sfx/<pack>.png`.

Finding new recordings uses `scripts/freesound.py` with a free
`FREESOUND_API_KEY` (CC0 only). Read [sfx/SOUND_STYLE.md](../sfx/SOUND_STYLE.md)
before you change a sound.

## CI

[.github/workflows/test.yml](../.github/workflows/test.yml) runs on pushes and
pull requests to `main`: `bun install --frozen-lockfile` → `bun run types` →
`bun run lint` → `bun run test`. E2E does not run in CI.

## Release

1. Bump `version` in the root [package.json](../package.json). The client shows
   it (`__APP_VERSION__`).
2. `bun run release` — commits pending changes as "Bump version to X", creates
   the annotated tag `vX`, and pushes branch and tag.

## Deploy

Production is one Docker container behind a Cloudflare tunnel.

- [Dockerfile](../Dockerfile): stage 1 installs and builds the client; stage 2
  (`oven/bun:1-slim`) runs `bun apps/server/src/index.ts` with
  `NODE_ENV=production`, `PORT=8200`, `STATIC_DIR=/app/apps/client/dist`.
- [docker-compose.yml](../docker-compose.yml): binds `127.0.0.1:8200`, keeps the
  DB in the `ludo-data` volume (`DB_PATH=/app/data/ludo.db`), health-checks
  `/healthz`, reads `JWT_SECRET` from `.env`.
- [.github/workflows/deploy.yml](../.github/workflows/deploy.yml): on every push
  to `main`, SSH to the host, `git pull --ff-only`,
  `docker compose up -d --build`, prune images. Secrets: `SSH_HOST`,
  `SSH_PORT`, `SSH_USER`, `SSH_PRIVATE_KEY`. `SSH_PORT` must match the host's
  sshd `Port` (29643 since 2026-11-29); a wrong port fails the "Set up SSH"
  step with "No SSH answer from the host".

Games in progress survive a deploy: the server saves them to the volume, the
graceful shutdown tells clients `server-restart`, and clients reconnect for
several minutes.

`scripts/deploy.sh` (rsync + systemd) is an older path and is not used.
