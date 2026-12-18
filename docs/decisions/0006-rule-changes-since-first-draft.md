# 0006 — Rule changes since the first draft

- **Status:** record of changes (2026-05-02 → 2026-10-06)

The first rules draft (2026-05-01/02) differs from the game today. These
changes are on purpose. Do not bring back the old behavior without a new
decision.

| Topic            | First draft                                         | Now                                                                                        | Recorded   |
| ---------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------- |
| Safe squares     | The `S` start squares were safe.                    | No safe squares; start squares can be captured.                                            | 2026-05-25 |
| Home column      | Four capacity-1 squares (code drifted to a stack).  | One token per square; may jump over. See [0003](0003-home-column-one-token-per-square.md). | 2026-06-20 |
| Walls            | Planned as a room option.                           | Option `wallEnabled`, default off.                                                         | 2026-10-06 |
| Missed turn      | Bot logic auto-rolls and auto-picks for the player. | The turn is skipped; 3 in a row → kick.                                                    | 2026-10-06 |
| Turn timer       | Always 30 s.                                        | Option `timerEnabled`, default off; production only.                                       | 2026-10-06 |
| First turn       | Tiebreaker roll, highest starts.                    | Seat 1 starts (tiebreaker not wired, MOR-61).                                              | 2026-10-06 |
| Colors           | Random from all 8.                                  | First `S` of the priority list, shuffled.                                                  | 2026-10-06 |
| Owner            | Succession on disconnect was open.                  | Sticky: never changes.                                                                     | 2026-10-06 |
| Post-game window | 60 s.                                               | 15 min; any member can go back to the lobby.                                               | 2026-10-06 |
| Closing a room   | Owner can close.                                    | No close action; rooms expire.                                                             | 2026-10-06 |
| Rematch roster   | Currently seated players.                           | Every member, kicked players included.                                                     | 2026-10-06 |

Also new since the draft: options `autoMoveEnabled` (default on),
`startGuardEnabled` (default on) and `consecutiveSixLimitEnabled` (default off).
