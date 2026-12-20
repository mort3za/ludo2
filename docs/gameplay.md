# Gameplay

The rules of the game as the server enforces them. This file is the **spec**:
when the code and this file disagree, one of them is a bug — fix the code, or
change this file on purpose in the same commit.

- Board geometry and cell IDs: [board.md](board.md)
- Word meanings: [glossary.md](glossary.md)
- Why some rules are the way they are: [decisions/](decisions/)

## 1. Overview

A race game for **2 to 8 players**. Any mix of humans and bots is allowed, even
bots only. Each player has **4 tokens**. They start in the player's yard, go one
lap round a shared track, and end in the player's private home column. The
first player to fill their home column wins; the others play on for the
remaining places.

The **server decides everything**: dice values, legal moves, captures, turn
order, and the result. The client only shows the state and sends the player's
choices. See [decisions/0001](decisions/0001-server-authoritative-engine.md).

## 2. Before the game

### Room and lobby

1. A player clicks **Play** on the home page. The server creates a room and the
   player lands in its lobby. (The HTTP API also accepts 0–3 bots at creation;
   the home page sends 0.)
2. The room has a **share link**. Anyone with the link can join until the room
   holds **8 members** (humans + bots). There is no public room list.
3. The **owner** is the first human to join — in practice, the creator.
   Ownership never moves, not even when the owner disconnects.
4. In the lobby:
   - The owner can add bots, remove members (not themselves), and set the
     [optional rules](#6-optional-rules).
   - Every member can change their own display name (2–20 characters).
   - Each human marks **ready**. Bots are always ready.
5. The owner starts the game when there are **at least 2 members** and **all of
   them are ready**.

### Seats, board size and colors

- The board has `S = clamp(member count, 4, 8)` seats. A 3-player game uses a
  4-seat board; a 6-player game uses a 6-seat board.
- Humans get the low seat numbers, then bots. So seat 1 is a human whenever a
  human plays.
- **2 players** sit on seats 1 and 3 of a 4-seat board (opposite corners).
  Otherwise players fill seats `1..n` and the rest stay **empty**.
- Colors: the server takes the first `S` colors of the priority list
  `red, blue, green, yellow, purple, orange, cyan, pink` and shuffles them over
  the seats. A 4-seat board always uses the classic four colors. Players cannot
  pick a color.
- Each client turns the board so that the viewer's own arm points down and
  their yard is at the bottom-left. This is display only.

### First turn

**Seat 1 starts.** Play goes clockwise (seat `n` → seat `n+1`, wrapping to 1).

## 3. A turn

1. **Roll.** A human presses the dice; the server makes the value (CSPRNG,
   1–6). A bot rolls by itself after a short delay.
2. **Find legal moves.** The server lists every token that can use the roll
   (rules in §4).
3. **Resolve.**
   - **No legal move:** the turn passes — unless the roll was a 6 (see below).
   - **Auto-resolve:** the server plays the move by itself when **exactly one**
     legal move exists, or when **all** legal moves are yard deploys (they are
     all the same move). This is always on for bots, and on for humans while
     the _Auto-move_ option is on.
   - **Otherwise** the player picks a token.
4. **Apply** the move: move the token, then capture (§4.3) and check for a
   finished seat (§4.6).
5. **Next.** After a 6 the same player rolls again. Otherwise the turn goes to
   the next seat that is active and not yet finished.

### Rolling a six

- A 6 always gives one more roll — **even if the 6 had no legal move**.
- No extra roll when that 6 brought the player's **last** token home.
- With the _Three-sixes limit_ option on: the third 6 in a row is void (no
  move) and the turn passes. A 6 with no legal move still counts.

## 4. Movement rules

### 4.1 Leaving the yard

- A token leaves the yard only on a **6**. It goes to the seat's **start
  square**.
- A 6 never forces a deploy; the player may move another token instead.
- With the _Start guard_ option on (default): no deploy while one of the
  player's own tokens still stands on their start square.
- With _Walls_ on: no deploy onto a start square that holds an opponent wall.

### 4.2 Moving

- Tokens move **clockwise**, exactly as many squares as the roll. A roll is
  never split between tokens.
- After one full lap a token turns from its **entry square** into its home
  column. It never goes round a second time.

### 4.3 Capturing

- A token that lands on a track square holding **exactly one** token of
  another color sends that token back to its yard.
- A square with **two or more** other tokens is never captured, with or without
  walls. The moving token just shares the square.
- There are **no safe squares**. Start squares can be captured too.
- A player never captures their own tokens. Home columns and yards are private,
  so no capture happens there.

### 4.4 Walls (option, default off)

- Two or more tokens of **one color** on one track square form a **wall**.
- Opponents can neither **land on** nor **pass through** a wall.
- The owner's own tokens pass freely. A wall breaks when one of its tokens
  moves away.

### 4.5 Home column

- Each seat has a private home column of **4 squares**, `H/<seat>/1..4`. There
  is no extra center or goal square: the four squares **are** the goal.
- **Each home square holds one token at most.** No stacking in the home
  column.
- A token may **pass over** an occupied home square, but must **land on** an
  empty one.
- **Exact roll:** a move that goes past square 4 is not legal. There is no
  bounce-back.
- A token on square 4 cannot move again.

See [decisions/0003](decisions/0003-home-column-one-token-per-square.md).

### 4.6 Finishing and winning

- A seat **finishes** when all 4 of its tokens are in its home column — which,
  with one token per square, means all 4 squares are full.
- Finished seats go into the **standings** in the order they finish (1st,
  2nd, …). Every player is told at once, and the finished player sees their
  place while play continues for everyone else.
- When only **one** unfinished active seat is left, the server places it at
  once and the game ends. Nobody plays alone.

## 5. Missed turns, kicks and leaving

These rules apply only while the _Turn timer_ option is on.

- A human turn has a **30 s** deadline. It covers both the roll and the move
  pick. The deadline the clients show also includes the short dice and
  turn-change animation hold, and the server fires at exactly that deadline.
- When the deadline passes, the turn is **skipped**: no auto-roll, no auto-move.
  The seat's missed-turn counter goes up by 1.
- A "no legal move" pass is **not** a missed turn.
- The counter goes back to 0 when the player **rolls**. A reconnect alone does
  not reset it.
- After **3 missed turns in a row** the player is **kicked**:
  - the seat becomes **vacant**,
  - all of its tokens leave the board,
  - turn order skips it from now on, and
  - no bot takes the seat over,
  - but the player stays connected and watches as a spectator.
- If a kick leaves one unfinished active seat, that seat is placed and the game
  ends. If it leaves none, the game ends with the standings it has.
- Bot turns have no timer.

There is **no voluntary "leave game" action** yet.

> ⚠️ The turn timer runs **only in production builds**. In development there is
> no countdown, no skip, and no kick, whatever the option says. See
> [development.md](development.md#development-vs-production).

## 6. Optional rules

The owner sets these in the lobby. They are stored with the room, so they
survive a restart, and a rematch keeps them.

| Option            | Key                          | Default | Effect when on                                           |
| ----------------- | ---------------------------- | ------- | -------------------------------------------------------- |
| Walls             | `wallEnabled`                | off     | Two same-color tokens on a track square block opponents. |
| Auto-move         | `autoMoveEnabled`            | **on**  | A human turn with one real choice plays itself.          |
| Turn timer        | `timerEnabled`               | off     | 30 s per turn; 3 missed turns in a row → kick.           |
| Start guard       | `startGuardEnabled`          | **on**  | No deploy while an own token is on the start square.     |
| Three-sixes limit | `consecutiveSixLimitEnabled` | off     | The third 6 in a row is void and ends the turn.          |

Source of truth: `DEFAULT_GAME_OPTIONS` in
[packages/shared/src/constants/rules.ts](../packages/shared/src/constants/rules.ts).

## 7. Connections

- **Seat states.** Every seat is one of: **active** (a human or bot plays it),
  **vacant** (its player was kicked), or **empty** (nobody sat there at the
  start). Vacant and empty seats have no tokens, no turns and no place in the
  standings.
- **Disconnect.** A player who drops keeps their seat. Other players see an
  _Away_ label. If the timer is on, their turns time out like any idle turn.
- **Reconnect.** The client reconnects by itself and the server sends the full
  current state, plus the live turn deadline. If it is still that player's
  turn, they can act on it.
- **Server restart.** In-progress games are saved after every change and come
  back after a restart; players reconnect to them. A resumed turn gets a fresh
  30 s.
- **Spectators.** Kicked players, and anyone who opens the link while a game
  runs, see the board but cannot act.

## 8. After the game

- The room enters its **post-game** phase. The result page shows the
  standings. Kicked players share the place after the last placed seat.
- The **owner** can start a **rematch**: a new game, same room, same options,
  new colors. Every member gets a seat again — kicked players too, since a kick
  only lasts one game.
- **Any member** can choose **Back to lobby**. The whole room returns to the
  lobby: same members, humans not ready, bots ready. Spectators take the free
  seats as members (not ready), in the order they came; the rest keep watching.

## 9. Lifetimes

| What                  | How long                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| Idle lobby            | Removed when **nobody is connected** and 15 min passed since it opened.                               |
| Running game          | Never removed for being idle.                                                                         |
| Post-game room        | Removed when nobody is connected and 15 min passed since the game ended.                              |
| Match link            | Stops working **24 h** after the room was created, in any phase.                                      |
| Finished game records | Deleted when the post-game room is removed; a daily purge removes any left 24 h after the game ended. |

An expired link shows _"This match link has expired"_; an unknown one shows
_"This match link is not valid"_.

## 10. Timing constants

All in `TIMINGS`, [packages/shared/src/constants/rules.ts](../packages/shared/src/constants/rules.ts).

| Constant             | Value  | Use                                                        |
| -------------------- | ------ | ---------------------------------------------------------- |
| `diceReveal`         | 600 ms | Dice throw, until it lands on the value (`DICE_HITS_MS`).  |
| `diceShow`           | 300 ms | Hold after the dice settles, before the token moves.       |
| `turnPass`           | 500 ms | Pause when the turn changes.                               |
| `tokenStep`          | 140 ms | Time per square a token travels (also the CSS transition). |
| `legalFlashStep`     | 250 ms | One on or off step of the legal-token flash.               |
| `legalFlashDuration` | 3 s    | How long legal tokens flash before they hold still.        |
| `turnTimeout`        | 30 s   | Turn deadline (timer option on, production only).          |
| `kickAfterMisses`    | 3      | Missed turns in a row before a kick.                       |
| `idleRoomExpiry`     | 15 min | Idle lobby lifetime.                                       |
| `postGameWindow`     | 15 min | Post-game room lifetime; result API window.                |
| `matchLifetime`      | 24 h   | Absolute link lifetime.                                    |
| `gameRetention`      | 24 h   | Retired rows kept before the daily purge.                  |

Bots also wait about 800 ms before they roll and 600 ms before they pick a move,
so humans can follow them.

## 11. Not in the game (yet)

- First-turn tiebreaker roll — seat 1 always starts.
- Voluntary leave / forfeit.
- Player stats, rating, match history.

See [roadmap.md](roadmap.md).
