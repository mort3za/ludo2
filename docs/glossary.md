# Glossary

One meaning per word. Code, docs, tickets and UI copy use these words in exactly
this sense. Symbols (`S`, `K`, `L`, `M`, `si`, `drv`) are in
[board.md](board.md#constants).

## Board

| Term             | Meaning                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Board**        | The whole play surface: `S` arms (a cross for 4, a star for 5–8), with yards and home columns.                                 |
| **Arm**          | One of the `S` equal parts of the board. Holds `K = 11` track squares, plus its seat's yard and home column.                   |
| **Cell**         | Any one position: a yard slot, a track square or a home square. Named by a **cell ID**.                                        |
| **Cell ID**      | The string name of a cell: `Y/<seat>/<slot>`, `T/<index>` or `H/<seat>/<i>`.                                                   |
| **Track**        | The shared loop of `S × K` squares, `T/1..T/(S×K)`. Tokens go round it clockwise.                                              |
| **Yard**         | A seat's 4 slots off the track. Tokens start here and come back here when captured.                                            |
| **Start square** | The track square a token enters on a deploy: `T/((si−1)×K+1)`. Not safe.                                                       |
| **Entry square** | The last track square before a seat's home column: `T/((si−1)×K)`; seat 1 wraps to `T/(S×K)`.                                  |
| **Home column**  | A seat's private 4 squares, `H/<seat>/1..4`. One token per square, forward only, no captures. Filling all 4 finishes the seat. |
| **Safe square**  | Not used. The game has no safe squares.                                                                                        |

## Tokens and moves

| Term             | Meaning                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Token**        | A game piece. Each seat has 4. A token is always on exactly one cell. ID format: `<seat>-<n>`.                                   |
| **Deploy**       | Move a token from the yard to the start square. Needs a 6.                                                                       |
| **Legal move**   | A token the current roll lets move, with its target cell.                                                                        |
| **Path**         | The cells a move visits after its origin, in order. Used for wall checks and the step animation.                                 |
| **Pass through** | A path that crosses a cell without stopping on it.                                                                               |
| **Capture**      | Landing on a track square with exactly one token of another color, which goes back to its yard.                                  |
| **Wall**         | With the walls option on: 2+ tokens of one color on one track square. Opponents cannot land on or pass it. Code name: **block**. |
| **Overshoot**    | A move past `H/si/4`. Never legal.                                                                                               |

## Turns

| Term             | Meaning                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| **Turn**         | One seat's go: roll → legal moves → pick → apply → next.                                       |
| **Roll**         | The server makes a dice value 1–6. Humans start it; bots roll by themselves.                   |
| **Extra roll**   | The bonus roll after a 6. Also called extra turn.                                              |
| **Auto-resolve** | The server plays a move by itself when there is only one real choice (see auto-move option).   |
| **Pass**         | A turn that ends with no move because no legal move exists. Not a missed turn.                 |
| **Missed turn**  | A human turn whose deadline passed with no roll or move. 3 in a row → kick.                    |
| **Kick**         | Removal from the running game after 3 missed turns. The seat becomes vacant; its tokens leave. |
| **Deadline**     | The epoch-ms time a timed turn ends. Sent in `turn` messages; `0` means no timer.              |

## Players and rooms

| Term            | Meaning                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Player**      | A human or bot in a seat. Identity (player ID) is separate from color and seat.                                       |
| **Guest**       | A human identity the server makes on first visit: a random player ID inside a signed JWT. No sign-up.                 |
| **Bot**         | A server-run player with a **personality**. Always ready. Named `Bot_<n>`.                                            |
| **Personality** | A bot's move-scoring style: `aggressor`, `defender` or `sprinter`. Drawn at random when the bot is added.             |
| **Room**        | What a share link points to: members, owner, options, and the current game.                                           |
| **Member**      | A human or bot in a room's roster (max 8).                                                                            |
| **Owner**       | The first human to join a room. Starts the game, sets options, adds/removes members, starts a rematch. Never changes. |
| **Lobby**       | The room phase before a game, where members get ready and the owner sets options.                                     |
| **Options**     | The five per-room rule switches (`GameOptions`). See [gameplay.md §6](gameplay.md#6-optional-rules).                  |
| **Spectator**   | A connected person with no seat. Sees the game, cannot act.                                                           |
| **Color**       | A seat's color for one game. Drawn by the server; never chosen.                                                       |

## Seat states

| Term       | Meaning                                                                 |
| ---------- | ----------------------------------------------------------------------- |
| **Active** | A human or bot plays this seat.                                         |
| **Vacant** | The seat's player was kicked. No tokens, skipped, not in the standings. |
| **Empty**  | Nobody sat here at the start. No tokens, skipped, not in the standings. |

## Game lifecycle

| Term               | Meaning                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| **Game**           | One match from the first roll to the final standings. Has a `gameId`.                             |
| **Room phase**     | `lobby` → `playing` → `post-game`, then back to `lobby` or on to a rematch.                       |
| **Game status**    | `rolling` (waiting for a roll), `moving` (waiting for a pick), `finished`.                        |
| **Finished seat**  | A seat with all 4 home squares full. Placed in the standings.                                     |
| **Standings**      | Seat indices in finishing order. `standings[0]` won.                                              |
| **Rematch**        | A new game in the same room, same options, new colors, all members seated again.                  |
| **Back to lobby**  | Any member returns the whole post-game room to its lobby.                                         |
| **Snapshot**       | The full saved game state in the `games` table, written after every change, used after a restart. |
| **Match lifetime** | 24 h from room creation. After it the link answers "expired".                                     |
