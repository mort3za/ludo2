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

Rows 1–2 were found while rewriting these docs (2026-12-01), rows 3–4 during
the Grove redesign (2026-12-19). Each one is small; none is fixed yet.

| #   | Gap                                                                                                                                                                             | Where                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | `scripts/deploy.sh` (rsync + systemd + `--migrate`) does not match the real deploy (Docker Compose via GitHub Actions).                                                         | `scripts/deploy.sh`                    |
| 2   | The comment `createDb(); // in-memory SQLite` is wrong when `DB_PATH` is set.                                                                                                   | `apps/server/src/index.ts`             |
| 3   | 13 locales miss 9 keys (`nav.theme`, `nav.themes.*`, `postgame.loading`, `room.startGuard*`, `room.consecutiveSixLimit*`); `fa` misses the last two. They fall back to English. | `apps/client/src/shared/i18n/locales/` |
| 4   | `public/sw.js` is a retired worker that only unregisters old installs. Delete it once old installs have updated (a few months after 2026-12-19).                                | `apps/client/public/sw.js`             |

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
- `@tanstack/vue-query` — registered in `main.ts`, no queries.
