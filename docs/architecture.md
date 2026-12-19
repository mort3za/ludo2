# Architecture

How the system is built and why. The wire format is in
[protocol.md](protocol.md); the rules are in [gameplay.md](gameplay.md).

## At a glance

```text
 Browser (Vue SPA)                         Bun server (one process)
┌──────────────────────┐   HTTP (JSON)   ┌──────────────────────────────────┐
│ pages / features     │ ──────────────▶ │ http/routes.ts  auth, rooms,     │
│ useGameAnimation     │                 │                 result, health   │
│ ws.ts (reconnects)   │ ◀────────────▶  │ ws/router.ts    lobby + game     │
└──────────────────────┘   WebSocket     │ rooms/*         room + session   │
          ▲                              │ game/*          rules, AI, RNG   │
          │ same types + board logic     │ db/*            SQLite (Drizzle) │
┌──────────────────────┐                 └──────────────────────────────────┘
│ packages/shared      │ ◀─── imported by both ───┘
└──────────────────────┘
```

- **Server-authoritative.** The server owns the game state and makes every
  decision. The client draws, animates, and sends intents (`roll`,
  `move tokenId`). See [decisions/0001](decisions/0001-server-authoritative-engine.md).
- **One process, one origin in production.** The Bun server serves the API, the
  WebSocket and the built SPA.
- **State lives in memory**, with a SQLite snapshot after each change so games
  survive a restart.

## Repository

Bun workspace monorepo.

```text
apps/
  client/          Vue 3 SPA
  server/          Bun HTTP + WebSocket server, rules engine
packages/
  shared/          Types, constants, pure board logic (no framework)
e2e/               Playwright specs
scripts/           release.sh, deploy.sh (legacy)
docs/              This documentation
```

Why a monorepo: one dependency graph, shared TypeScript types with no publish
step, and one commit can change UI, protocol and rules together.

TypeScript is strict everywhere (`strict`, `noUncheckedIndexedAccess`).

## packages/shared

Pure TypeScript, no runtime dependencies. Anything both sides need lives here,
so the client highlights exactly the moves the server will accept.

| Path                             | Contents                                                     |
| -------------------------------- | ------------------------------------------------------------ |
| `types/game.ts`                  | `GameState`, `Seat`, `Token`, `GameOptions`, `GameStatus`    |
| `types/ws.ts`                    | `ClientMessage`, `ServerMessage`, `LobbyPlayer`              |
| `types/player.ts`, `types/ai.ts` | `PlayerColor`, `SeatState`, `BotPersonality`                 |
| `constants/board.ts`             | `MIN_SEATS`, `MAX_SEATS`, `CELLS_PER_ARM`, colors            |
| `constants/rules.ts`             | `DEFAULT_GAME_OPTIONS`, `DEFAULT_RULES`, `TIMINGS`           |
| `constants/network.ts`           | `SERVER_PORT = 8200`, `CLIENT_PORT = 8100`                   |
| `board/*`                        | `parseCell`, `stepPath`, `legalMoves`, walls, seats, palette |

The package exports its `.ts` sources directly (no build step).

## apps/server

Runtime: Bun (`Bun.serve` with WebSocket upgrade). Libraries: `drizzle-orm`
(SQLite via `bun:sqlite`), `jose` (JWT). Entry:
[src/index.ts](../apps/server/src/index.ts).

| Folder          | Role                                                                                                                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`      | Wiring: config, DB, restore saved games, `Bun.serve`, sweeps, graceful shutdown.                                                                                                                                           |
| `http/`         | REST routes, rate limits, static SPA with cache headers.                                                                                                                                                                   |
| `ws/`           | `protocol.ts` parses client messages; `router.ts` dispatches them, broadcasts, runs timers; dev-only debug handlers.                                                                                                       |
| `rooms/`        | `room.ts` — lobby model (pure functions, return a new `Room`). `game-session.ts` — the live game: roll, move, timeout, turn order. `init-game.ts` — seats, colors, tokens. `game-persistence.ts` — snapshot (de)serialize. |
| `game/`         | Rules pieces: `actions/` (roll, move/capture, timeout/kick), `rules/` (terminal, standings), `ai/` (bot driver + picker), `rng/` (crypto RNG).                                                                             |
| `db/`           | Drizzle schema, idempotent `applySchema` (adds missing columns), repositories.                                                                                                                                             |
| `auth/`         | Guest JWT issue / verify / refresh.                                                                                                                                                                                        |
| `lib/logger.ts` | `[time] LEVEL message key=value` logs, filtered by `LOG_LEVEL`.                                                                                                                                                            |

### State ownership

- `rooms: Map<roomId, Room>` in `index.ts` — the lobby view of every live room.
- Inside the router: `gameSessions: Map<roomId, GameSession>`, turn timers,
  connected sockets per room.
- `GameSession` holds the `GameState` plus server-only data: RNG, missed-turn
  counters, turn deadline, last roll time, and (dev only) an undo stack and
  forced dice. Roll and move handlers **change the session in place** and
  return the `ServerMessage[]` to broadcast. See
  [decisions/0002](decisions/0002-in-memory-session-with-snapshots.md).

### A move, end to end

1. Client sends `{type:"move", tokenId}`.
2. `protocol.ts` validates the shape; `router.dispatch` checks the sender is a
   member and the active seat.
3. `handleMove` recomputes `legalMoves`, rejects anything not in it, applies
   the move and capture, updates standings, picks the next turn.
4. The router broadcasts `moved` (with the full `path`), maybe `captured`,
   maybe `placed` (a seat finished, the game goes on), then `turn` or
   `finished`.
5. The router re-arms the turn timer or schedules the bot, and saves the
   snapshot.

### Bots

`scheduleBotTurn` ([game/ai/driver.ts](../apps/server/src/game/ai/driver.ts))
runs when a bot holds the turn: wait, roll, and if a pick is needed, wait again
and call `pickMove`. The picker gives each legal move one score from the first
case that fits — **capture** (lands on a lone opponent), **deploy**, **escape**
(leaves a square an opponent 1–6 behind can reach), or plain **progress** — and
takes the highest. The weights come from the bot's personality:

| Personality | Capture | Deploy | Escape | Progress | Style                    |
| ----------- | ------- | ------ | ------ | -------- | ------------------------ |
| aggressor   | 1000    | 500    | 300    | 1        | Hunts; the default.      |
| defender    | 800     | 250    | 900    | 1        | Safety first.            |
| sprinter    | 700     | 800    | 200    | 5        | Races and deploys early. |

Rescuing a threatened token within 6 squares of its entry scores
capture + escape, the top score for every personality. The personality is drawn
at random when the bot joins (`addBotMember`); move choice is deterministic for
a given personality, so tests are stable. Personalities are not shown in the UI.

### Timers and sweeps

| Timer                      | Where            | What it does                                                                                                   |
| -------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| Turn timeout               | router, per room | Fires at the shown deadline → `handleTimeout`. Production only.                                                |
| Bot delays                 | AI driver        | ~800 ms before roll, ~600 ms before pick.                                                                      |
| Expiry sweep (every 1 min) | `index.ts`       | Soft-deletes rooms past the 24 h lifetime; removes idle lobbies and old post-game rooms with nobody connected. |
| Purge (every 24 h)         | `index.ts`       | Hard-deletes retired games and soft-deleted rooms older than 24 h.                                             |

### Persistence

SQLite through Drizzle. `DB_PATH` selects the file; without it the DB is
`:memory:` (the dev default). Tables:

| Table      | Holds                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| `rooms`    | Board size, bot count at creation, the five options, phase, `created_at`, `deleted_at`.               |
| `games`    | One row per game: `snapshot` (full JSON state + roster + missed turns), `completed_at`, `deleted_at`. |
| `move_log` | Schema only — nothing writes to it yet.                                                               |
| `players`  | Schema only — unused.                                                                                 |

- A game's snapshot is written after every state change.
- On boot the server first expires rooms past their lifetime, then restores
  every non-completed, non-deleted game. A restored turn gets a fresh deadline.
- A finished game keeps its final snapshot, flagged completed, for the post-game
  window so `GET /rooms/:id/result` works across refreshes and restarts.
- Rooms are **soft-deleted** at the 24 h lifetime so an old link can say
  "expired" instead of making a new lobby.

### Auth

Guest-first, no sign-up:

1. `POST /auth/guest` returns `{token, playerId}`. The token is an HS256 JWT
   (`pid` claim), valid 7 days, signed with `JWT_SECRET`.
2. The client stores it in **`sessionStorage`** (per tab, so two tabs are two
   players), and refreshes it on the room page via `POST /auth/refresh`.
3. HTTP sends `Authorization: Bearer <token>`; the WebSocket sends
   `?token=…&name=…` on the upgrade URL.
4. Only a `401` makes the client drop its identity. Network errors and `5xx`
   keep it, so a deploy does not cost a player their seat.

### HTTP hardening

- Token-bucket rate limits by `X-Forwarded-For`: `/auth/guest` 10/min,
  `POST /rooms` 5/min.
- Static files: `/assets/*` (content-hashed) are `immutable` for a year;
  everything else is `no-cache` with an ETag. Unknown paths get `index.html`
  (SPA fallback).
- `SIGTERM`/`SIGINT`: stop timers, send `error: server-restart`, close sockets
  with code 1012, exit (5 s hard limit).

## apps/client

Vite 8 · Vue 3 (`<script setup>`, TS) · Vue Router 4 · Pinia · Tailwind CSS v4
(CSS-first, no `tailwind.config.js`) · vue-i18n 11. Path alias `@` → `src/`.

Layered folders, feature-sliced style. Keep imports pointing down the table
(pages → features → entities → shared):

| Folder            | Contents                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `app/`            | `App.vue`, `AppBackground.vue` (drawn SVG landscape).                                                                               |
| `pages/`          | Routes: Home, Room (lobby), Match, PostGame, HowToPlay, About.                                                                      |
| `features/match/` | Dice, status text, seat plates, turn timer ring, capture toast, reconnect banner, standings, `use-game-animation.ts`.               |
| `entities/game/`  | `BoardView.vue` (composition), `BoardCanvas.vue`, `BoardTokenButtons.vue`, `board-engine/` (canvas engine) and `board-geometry.ts`. |
| `shared/`         | `api/` (HTTP client), `lib/` (ws, sound, theme, player name), `ui/` (D* primitives, header, selectors), `i18n/`, `config/`.         |
| `stores/`         | Pinia: `session` (token, playerId), `game-result`.                                                                                  |
| `styles/`         | `main.css` (Grove tokens, theme, utilities), `button.css`.                                                                          |

### Routes

| Path                 | Page          | Role                                     |
| -------------------- | ------------- | ---------------------------------------- |
| `/`                  | HomePage      | Play button, name, theme, language.      |
| `/room/:roomId`      | RoomPage      | Join, lobby, ready, options. Share link. |
| `/match/:roomId`     | MatchPage     | The board and turn UI.                   |
| `/post-game/:roomId` | PostGamePage  | Standings, rematch, back to lobby.       |
| `/how-to-play`       | HowToPlayPage | Rules for players.                       |
| `/about`             | AboutPage     | About the project.                       |

### Realtime client

- [shared/lib/ws.ts](../apps/client/src/shared/lib/ws.ts) — one socket per room
  page. It reconnects with backoff (1, 2, 4, 8, then 15 s), up to 20 tries, then
  shows "Connection lost". When the tab comes back or the network returns, it
  tries again at once, also in the middle of a backoff wait. A message sent
  while the socket is not open is dropped, so the match page blocks roll and
  move until it is connected again. If a roll is lost anyway (a dead socket
  that still looks open), the die stops shaking as soon as the server's answer
  lets the player roll again.
- [features/match/use-game-animation.ts](../apps/client/src/features/match/use-game-animation.ts)
  — turns server messages into board state. **Animations come only from server
  events**; there is no client-side game logic. Messages are queued while a
  token moves: `rolled` spins the dice, `moved` glides the token along
  `path` at `TIMINGS.tokenStep` per cell (the state takes its new cell once,
  at the last hop; `onStep` still fires on every hop for the land sound), `captured` sends a token home, `state`
  replaces everything (reconnect/resync) without animation.
- The client sends `resync` when it suspects it missed something (for example
  after the tab was in the background).

### Other client systems

Design, tokens, match layout, i18n/RTL, sound and performance rules: see
[ui.md](ui.md).

`@tanstack/vue-query` is installed and registered but no query uses it yet.

## Testing

- **Unit (Vitest):** rules, room, session, router, protocol, persistence, DB on
  the server; board logic in shared; components and composables on the client
  (jsdom). Test files sit next to the code (`*.test.ts`).
- **Scenario builder:** [apps/server/src/test/make-state.ts](../apps/server/src/test/make-state.ts)
  builds any `GameState` for a test (`makeState`, `seat`, `tok`).
- **E2E (Playwright, `e2e/`):** create/join, golden path, solo vs AI, turn flow,
  reconnect, rematch, timeout-kick, i18n.

How to run them: [development.md](development.md#tests).
