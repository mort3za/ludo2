# 0002 — In-memory game session, saved as snapshots

- **Status:** accepted (2026-06, MOR-68; snapshots added later)

## Context

Two game models were built:

1. A **mutable session** (`apps/server/src/rooms/game-session.ts`): roll and
   move handlers change the state in place.
2. A **snapshot + event log** model (`game/snapshots/game-log.ts`,
   `ws/reconnect.ts`): immutable state rebuilt by replaying a log.

Games must survive a server restart (every deploy restarts the server).

## Decision

- Use the **mutable session** for live play.
- For durability, write the **whole state** (plus roster, owner, board size and
  missed-turn counters) as one JSON **snapshot** to the `games` table after
  every change. On boot, restore every unfinished game from its snapshot.
- Reconnect = send the current state. No replay.

## Consequences

- Simple code, one source of truth in memory, restart-safe.
- No per-move history: the `move_log` table and `GET /games/:id/history` exist
  but stay empty. Replays, audit or stats would need the log written per action.
- The snapshot + log code is tested but unused. Keep it only if a replay or
  audit feature is planned; otherwise delete it (see [roadmap](../roadmap.md)).
