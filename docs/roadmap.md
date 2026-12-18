# Roadmap and known gaps

Work items are tracked in Linear
([Ludo 2 — Real-time Multiplayer](https://linear.app/morteza67/project/ludo-2-real-time-multiplayer-b73cedf52453)).
This page keeps the **why** and the **state of the code** that tickets do not
hold. Add new deferred work to Linear, not here.

## Deferred features

Keep each of these behind a clear seam (an option, a module), never hard-coded.

| Feature                        | State today                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| First-turn tiebreaker (MOR-61) | `resolveTiebreaker` and the `tiebreaker` game status exist but are not wired. Seat 1 starts.                                                |
| Voluntary leave / forfeit      | No action. Plan: same effect as a kick (seat vacant, tokens removed).                                                                       |
| Stats, rating, history         | Needs the move log written per action and a players table in use. See [decisions/0002](decisions/0002-in-memory-session-with-snapshots.md). |
| Accounts / OAuth               | Guest JWT only. See [decisions/0005](decisions/0005-guest-identity-per-tab.md).                                                             |
| Smarter bots                   | Personality-weighted heuristics only; no look-ahead.                                                                                        |

## Known gaps

Rows 1–3 were found while rewriting these docs (2026-12-01), rows 4–7 by the
logic audit (2026-12-18). Each one is small; none is fixed yet.

| #   | Gap                                                                                                                                                                                                                                                                  | Where                                            |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1   | Font stacks start with `akkurat` and `fragmentMono`, which are not bundled.                                                                                                                                                                                          | `apps/client/src/styles/main.css`                |
| 2   | `scripts/deploy.sh` (rsync + systemd + `--migrate`) does not match the real deploy (Docker Compose via GitHub Actions).                                                                                                                                              | `scripts/deploy.sh`                              |
| 3   | The comment `createDb(); // in-memory SQLite` is wrong when `DB_PATH` is set.                                                                                                                                                                                        | `apps/server/src/index.ts`                       |
| 4   | A seat that finishes while the game goes on is placed on the server, but no message says so: the client learns the standings only from `finished`, so a player who finished 1st sees nothing until the game ends. A `placed` message would fix it (protocol change). | `rooms/game-session.ts`, `use-game-animation.ts` |
| 5   | A spectator stays a spectator after "Back to lobby": `joinRoom` refuses a known spectator, so they cannot take a free seat in the next game. The spec does not say what should happen.                                                                               | `rooms/room.ts`                                  |
| 6   | Four e2e tests are stale: `create-room` (2) and `golden-path` wait for the removed `room-id` test id; `i18n` clicks a "فارسی" button that is now a `<select>` (`LocaleSelect`).                                                                                      | `e2e/*.spec.ts`                                  |
| 7   | E2E in parallel hits the per-IP rate limits (10 guest logins, 5 rooms per minute): every local test shares one IP. Tests pass one by one.                                                                                                                            | `http/routes.ts`, `playwright.config.ts`         |

## Unused code

Tested or wired, but nothing calls it. Delete it, or give it a ticket that uses
it.

- `isSafeSquare` (shared) — and it contradicts the "no safe squares" rule.
- `legalMoves()` defaults `wallEnabled` to `true`, but the option default is off. Every caller passes it, so it is only a trap.
- The spectator check in the router's `requireActivePlayer` — `dispatch` refuses non-members before it.
- `DEFAULT_RULES.captureSendsHome`, `DEFAULT_RULES.mustRollSixToStart` — never read.
- `GameStatus` values `waiting` and `tiebreaker` — never set by the server.
- `autoPickToken` — left from the old "auto-play a missed turn" rule.
- `requestRematch` in `rooms/room.ts` — the router does rematch inline.
- Snapshot + log model: `game/snapshots/game-log.ts`, `ws/reconnect.ts`,
  `appendLogEntry`, the `move_log` table, `GET /games/:id/history`, and the
  client's `getGameHistory`.
- `players` table with `insertPlayer` / `getPlayer`; `updateRoomPhase`,
  `insertGame` repositories.
- `seatColor` in `board-geometry.ts`.
- `@tanstack/vue-query` — registered in `main.ts`, no queries.
