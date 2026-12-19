# Board

The board model: how cells are named, how seats sit, and how a token travels.
The engine works for any seat count `S`; the product uses `S = 4..8`.

Code: [packages/shared/src/board/](../packages/shared/src/board/) (logic) and
[apps/client/src/entities/game/board-geometry.ts](../apps/client/src/entities/game/board-geometry.ts)
(screen positions).

## Constants

| Symbol | Meaning                      | Value | Code constant            |
| ------ | ---------------------------- | ----- | ------------------------ |
| `S`    | Seats (board arms)           | 4..8  | `MIN_SEATS`, `MAX_SEATS` |
| `K`    | Track squares per arm        | 11    | `CELLS_PER_ARM`          |
| `L`    | Home column squares          | 4     | `HOME_COLUMN_LENGTH`     |
| `M`    | Yard slots / tokens per seat | 4     | `TOKENS_PER_PLAYER`      |
| `si`   | A seat index                 | 1..S  | —                        |
| `drv`  | A dice value                 | 1..6  | —                        |

Even a 2-player game uses a 4-arm board: fewer than 4 arms has no symmetric
shape. `S = 4` draws as a cross; `S ≥ 5` draws as a star.

## Cell IDs

Every position is exactly one cell, named by a slash-separated string. Seats and
indices are 1-based, with no zero padding.

| Kind        | Pattern           | Examples         | Notes                                                                   |
| ----------- | ----------------- | ---------------- | ----------------------------------------------------------------------- |
| Yard slot   | `Y/<seat>/<slot>` | `Y/1/1`, `Y/4/2` | Off the track. All 4 slots play the same; the slot is for drawing only. |
| Track       | `T/<index>`       | `T/1`, `T/44`    | `1..S×K`, the shared loop.                                              |
| Home column | `H/<seat>/<i>`    | `H/1/1`, `H/3/4` | `H/si/1` is next to the entry; `H/si/4` is the deepest.                 |

Helpers: `parseCell`, `yard`, `track`, `home` in
[cell.ts](../packages/shared/src/board/cell.ts). A token's life is
`Y/…` → `T/…` (one clockwise lap) → `H/…`.

## Seats

- Seats are numbered `1..S` **clockwise**.
- Seat 1 is the logical origin. Seats sit `360°/S` apart.
- Each client turns the drawing so the viewer's own arm points to the
  **bottom** and their yard sits at the **bottom-left**, like a chess board
  seen from your side (`boardRotation`). Cell IDs never change; this is
  display only.

Each seat has one yard, one start square, one entry square and one home column.

## Track indices

- Track length: `S × K` (44, 66 or 88 squares for 4, 6, 8 seats).
- **Start square** of seat `si`: `T/((si−1)×K + 1)`.
- **Entry square** of seat `si` (last track square before its home column):
  `T/((si−1)×K)`. For seat 1 that gives `T/0`, so seat 1 wraps to `T/(S×K)`.

The entry square is the square just before the seat's own start square.

| `S` | Length | Seat 1 start / entry | Seat 2          | Seat 3          | Seat 4          |
| --- | ------ | -------------------- | --------------- | --------------- | --------------- |
| 4   | 44     | `T/1` / `T/44`       | `T/12` / `T/11` | `T/23` / `T/22` | `T/34` / `T/33` |
| 6   | 66     | `T/1` / `T/66`       | `T/12` / `T/11` | `T/23` / `T/22` | `T/34` / `T/33` |
| 8   | 88     | `T/1` / `T/88`       | `T/12` / `T/11` | `T/23` / `T/22` | `T/34` / `T/33` |

Helpers: `startSquare`, `entrySquare` in
[seats.ts](../packages/shared/src/board/seats.ts).

## Token path

```text
Y/si/<slot>
  → (deploy on a 6)
T/((si−1)×K + 1)          start
  → clockwise round the loop …
T/((si−1)×K)              entry (seat 1: T/(S×K))
  → H/si/1 → H/si/2 → H/si/3 → H/si/4
```

From start to entry a token walks `S×K − 1` track squares; the next step enters
`H/si/1`. Total pips to bring one token home after its deploy:
`(S×K − 1) + L` = 47, 69 or 91 for 4, 6, 8 seats.

`stepPath(from, steps, seat, S)` in
[movement.ts](../packages/shared/src/board/movement.ts) returns the cells a move
visits. It does not check legality; `legalMoves` in
[legal-moves.ts](../packages/shared/src/board/legal-moves.ts) does (overshoot,
walls, start guard, home-square capacity).

## Colors

Color belongs to a seat **for one game**; it is not part of any cell ID and not
tied to the player's identity. See [gameplay.md §2](gameplay.md#seats-board-size-and-colors)
for how colors are drawn. Palette (8): red, blue, green, yellow, purple, orange,
cyan, pink.

## Screen layout

`computeBoardLayout(S)` maps every cell ID to an `(x, y)` point (cell pitch =
1 unit, center at `(0, 0)`). The 4-seat cross is hand-tuned; `S ≥ 5` uses a star
built from the same arm shape. The layout puts each start square on the board
edge next to its yard, and each entry square on the arm tip next to `H/si/1`.
Each yard sits on the bisector between two arms, far enough out to clear both
neighbours (`max(R + 2.5, 2.75 / sin(π/S))`, which only moves it for 7 and 8
seats).

`computeBoardFrame(S)` adds drawing-only data: the square viewBox, the panel
shape, the rotation of every cell's rounded square (snapped to its arm), the
entry chevron directions, the yard nests and one rosette leaf per seat.

[BoardView.vue](../apps/client/src/entities/game/BoardView.vue) draws the static
art once as SVG and places tokens, walls, badges and landing ghosts in an HTML
layer above it: each item is a one-unit box moved with
`translate(x·100%, y·100%)`, using cell points already turned by
`boardRotation` (see [ui.md](ui.md#board)).
