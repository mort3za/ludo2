# Protocol

Everything that crosses the wire. The TypeScript types in
[packages/shared/src/types/ws.ts](../packages/shared/src/types/ws.ts) are the
source of truth; this page explains them.

In development the client calls relative URLs and Vite proxies them to the
server. In production the server serves the client, so it is one origin.
`VITE_API_URL` can point the client at another origin.

## HTTP

All bodies are JSON. Errors are `{ "error": "<code>" }`. A body that is not a
JSON object gets `400 invalid-body`.

| Method | Path                     | Auth   | Body / result                                                                                        |
| ------ | ------------------------ | ------ | ---------------------------------------------------------------------------------------------------- |
| GET    | `/healthz`               | —      | `{ok:true}`, or `503 {ok:false}` when the DB fails.                                                  |
| POST   | `/auth/guest`            | —      | → `{token, playerId}`. Rate limit 10/min per IP.                                                     |
| POST   | `/auth/refresh`          | —      | `{token}` → `{token}` (new 7-day token). `401` if invalid or expired.                                |
| POST   | `/rooms`                 | Bearer | `{bots?: 0..3}` → `201 {roomId}`. Rate limit 5/min per IP.                                           |
| GET    | `/rooms/:roomId/result`  | Bearer | → `{state, endedAt}` of the last finished game. `404` none, `410` after the 15-min post-game window. |
| GET    | `/games/:gameId/history` | Bearer | → `{entries: []}`. Always empty today: no code writes the move log.                                  |

Rate limits apply in production only. Rate-limited requests get `429` with
`Retry-After: 60`. The client IP is
`CF-Connecting-IP`, else the last `X-Forwarded-For` entry (the one Cloudflare
adds; earlier entries come from the client).

## WebSocket

```text
GET /ws/<roomId>?token=<jwt>&name=<display name>
```

- Upgrade fails with `401` for a missing or invalid token, `400` for a missing
  room ID.
- After the upgrade the server checks the room. Unknown room →
  `error: room-not-found`; past its lifetime → `error: room-expired`. Then it
  closes the socket.
- On open the server joins the player to the room (or treats them as a
  returning member), broadcasts the lobby if the room is in its lobby, and
  sends the game snapshot if a game exists.
- All frames are JSON text: one message per frame.

### Client → server

| `type`            | Fields              | Who / when                                            |
| ----------------- | ------------------- | ----------------------------------------------------- |
| `ready`           | —                   | Lobby. Toggles the sender's ready flag.               |
| `set_name`        | `name`              | Lobby. Own name; server cleans it to 2–20 chars.      |
| `set_options`     | `options`           | Lobby, owner. Full `GameOptions` object.              |
| `add_bot`         | —                   | Lobby, owner.                                         |
| `remove_player`   | `playerId`          | Lobby, owner. Not the owner.                          |
| `start`           | —                   | Lobby, owner. ≥ 2 members, all ready.                 |
| `roll`            | —                   | Game, active seat, status `rolling`.                  |
| `move`            | `tokenId`           | Game, active seat, after a roll. Must be legal.       |
| `resync`          | —                   | Any time. Server re-sends the snapshot to the sender. |
| `rematch`         | —                   | Post-game, owner.                                     |
| `back_to_lobby`   | —                   | Post-game, any member.                                |
| `debug_set_state` | `scenario`          | **Dev only.** Load a named test position.             |
| `debug_undo`      | —                   | **Dev only.** Undo the last roll/move/timeout.        |
| `debug_set_dice`  | `seat`, `value` 1–6 | **Dev only.** Force that seat's next roll.            |

Debug messages answer `error: debug-disabled` in production.

### Server → client

| `type`     | Fields                                        | Sent when                                                       |
| ---------- | --------------------------------------------- | --------------------------------------------------------------- |
| `lobby`    | `players[]`, `ownerId`, `capacity`, `options` | Any lobby change, join, leave, reconnect.                       |
| `state`    | `state`, `deadline?`, `serverNow?`            | Game start, reconnect, resync, debug actions. Full `GameState`. |
| `turn`     | `seat`, `deadline`, `serverNow`               | A turn starts (also an extra roll). `deadline` 0 = no timer.    |
| `rolled`   | `seat`, `value`                               | After every roll.                                               |
| `moved`    | `tokenId`, `to`, `path[]`                     | After every move. `path` = cells visited, for the animation.    |
| `captured` | `tokenId`, `to`                               | Right after a `moved` that captured. `to` = a yard slot.        |
| `kicked`   | `seat`                                        | A seat was kicked for missed turns.                             |
| `presence` | `seat`, `connected`                           | A seated player dropped or came back during a game.             |
| `placed`   | `standings[]`                                 | A seat finished and the game goes on. Standings so far.         |
| `finished` | `standings[]`                                 | Game over. Also replayed on reconnect after the end.            |
| `error`    | `message`                                     | See the codes below.                                            |

`LobbyPlayer` = `{playerId, name, ready, isBot, connected}`.

**Typical order** for one human turn:
`turn` → (roll) `rolled` → (pick, or auto) `moved` [`captured`] [`placed`] →
`turn` | `finished`. With no legal move: `rolled` → `turn`.

**Reconnect / resync** sends `state` (with the live `deadline`), then `turn`
only if the status is `rolling`, or `finished` if the game is over. A `turn`
while the client is mid-move would reset it to `rolling`, so the server does not
send one then.

**Deadlines and clocks.** `deadline` is a server epoch time (ms). Every message
with a `deadline` also carries `serverNow`, the server's epoch time when it was
sent (stamped in `encodeServerMessage`). The client keeps the offset to its own
clock (`shared/lib/server-clock.ts`, synced when the message arrives) and
counts the deadline down on the server's clock, so a wrong device clock does
not change the countdown.

### Error codes

| Group  | Codes                                                                                                                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parse  | `invalid-json`, `invalid-format`, `unknown-type`, `missing-tokenId`, `missing-playerId`, `missing-name`, `missing-options`, `invalid-options`, `missing-scenario`, `invalid-seat`, `invalid-value` |
| Room   | `room-not-found`, `room-expired`, `room-full`, `not-in-room`, `not-in-lobby`, `not-in-post-game`, `already-joined`, `not-owner`, `cannot-start`, `cannot-remove-owner`, `invalid-name`             |
| Game   | `no-game`, `not-your-turn`, `not-a-player`, `not-rolling`, `not-moving`, `illegal-move`, `game-not-finished`                                                                                       |
| Server | `server-restart` (graceful shutdown; socket closes with code 1012)                                                                                                                                 |
| Dev    | `debug-disabled`, `unknown-scenario`, `unknown-seat`, `nothing-to-undo`                                                                                                                            |
