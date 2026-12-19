# Sound style: Ludo 2

Read this before you make or change a sound. Every sound belongs to one of the
**packs** below, and every pack has the same 10 sounds. The player picks a pack
in Settings (`shared/ui/SettingsButton.vue`); `cinematic` is the default.

- Patches: `sfx/packs/<pack>/patches/<name>.json` (game-sfx skill format), for
  every sound except dice-roll (built by a script, see Rules).
- Recordings: `sfx/packs/<pack>/sources/` (trimmed CC0 cuts), credits in
  `sfx/packs/<pack>/CREDITS.md`. Some packs have a `prepare.sh` that rebuilds
  `sources/` from the raw Freesound downloads.
- Game files: `apps/client/public/sounds/<pack>/<name>.ogg` (Ogg Opus, mono,
  48 kHz, 64 kbps). How to render: `apps/client/public/sounds/CREDITS.txt`.

## Identity

- **Game:** real-time multiplayer Ludo (race board game) for 2-8 players and
  bots. With bots, a turn passes every 2-3 s.
- **Look:** calm garden game ("Grove": white porcelain board on glass over
  drawn hills).
- **Engine:** Vue 3 web client, sounds played on Web Audio with the "playback"
  audio session (see `docs/decisions/0009-web-audio-on-the-playback-session.md`).
- **Personality (ux-sound §5):** the butler. Confirm what the player did, tell
  them only what they cannot easily see (their turn, a capture, the end).

## Packs

| Pack                  | Feeling                                                 | Materials and instruments                                                                                                 |
| --------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `cinematic` (default) | Rich, warm emotion; drama only on start, win, game over | Heavy die on a wooden table, chess pieces, concert harp, cellos and violins (D major)                                     |
| `warm-cozy`           | Family evening at a wooden table                        | A die on a wooden desk, knuckle taps, a felt-based chess piece, a home upright piano (C major); **no digital processing** |
| `playful`             | Party board game                                        | Plastic dice, pizzicato strings, handbells, cork pop, slide whistle, a small cheer                                        |
| `garden`              | The garden the board sits in                            | Go stones on wood, pebbles, water drops, bamboo chimes, one blackbird                                                     |

## Rules for every pack

- **Only real recordings** (Freesound CC0). No synth layers. The user rejected
  a synthesized set as "too digital".
- Light processing only: trim, fade, gain, gentle EQ, at most a small natural
  room on game-start / win / game-over, pitch shifts of 3 semitones or less to
  keep phrases in one key. `warm-cozy` stays even simpler: clean acoustic takes,
  trim/fade/level only.
- Every sound carries the feeling of its moment: dice = anticipation, my
  capture = joy (a clear small triumph), my token captured = a sad, losing
  "wah-wah", a capture between two other players = surprise ("whoa!"), my
  turn = a friendly nudge, win = joy, game over = a kind ending.
- The three captures start with the same hit: two game pieces (or stones)
  clashing in the pack's material. Never a knock on a table: the user heard it
  as a knock at the door.
- my-turn has its own shape in every pack: the **same note twice**, quickly,
  the second 2 dB softer ("ding-ding"). Captures rise or fall, so a repeated
  note cannot be mistaken for them. Do not give my-turn a rising or falling
  phrase.
- Per-turn sounds under 0.65 s; game-start, win and game-over up to about 2.5 s.
  Exception: dice-roll (next point).
- **dice-roll is built on the dice timeline, not rendered from a patch.**
  `scripts/sounds/build-dice-roll.ts` cuts single impacts from the pack's die
  recording and puts one on each time in `DICE_HITS_MS`
  (`packages/shared/src/constants/rules.ts`); the dice animation follows the
  same times. Gains fall like real bounces and the last hit (the landing) is
  firmer. The length rule is "to the landing at `TIMINGS.diceReveal` plus a
  short ring, at most 0.75 s". Same rules as above: real recordings only, cut,
  fade, gain, one high-pass (and the pack's low-pass), loudness.

## Loudness ladder (master.lufs, peak ceiling -1 dBFS)

The files are mastered to this ladder and play at volume 1 (`VOLUME` in
`use-sound.ts` is empty). Change a level here and in the patch, not in code.
One exception: another player's dice-roll plays "distant" (`DISTANT` in
`use-sound.ts`: 0.45 gain, about -7 dB, and a 1.8 kHz low-pass), so it sounds
across the table. The ladder level is for my own roll.
Short clicks measure 2-4 dB lower in LUFS than they sound.

| Tier                      | LUFS     | Sounds                                                                                        |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| Hero (once a game)        | -18      | win                                                                                           |
| Notification / event      | -23..-28 | my-turn -23, game-over -24, game-start -25, capture-win -26, capture-sad -27, capture-wow -28 |
| Signature (every turn)    | -29      | dice-roll                                                                                     |
| Micro feedback (user tap) | -29      | token-select                                                                                  |
| Ambient (every move)      | -31      | token-land                                                                                    |

Same targets in every pack, so switching packs does not change the loudness.
Peak ceiling -1 dBFS; sounds that play in normal turns stay at about -4.5 dBFS
or lower. In an 18 s stretch of bot play a pack plays 14 sounds at about
-29 LUFS (the first synthesized set played 32 at -24).

## Audit (ux-sound §10, 2026-12)

The audit below was made on the first set (11 synthesized marimba / kalimba /
chime sounds with one shared room reverb). Its keep/delete decisions hold for
every pack; the "now ..." notes describe the intermediate synth set that the
packs replaced. Measured in-game loudness (file LUFS + `VOLUME`): every sound sat between
-20.7 and -25.5 LUFS, so the per-turn cues were almost as loud as the win
jingle (no escalation), and in a bot game the player heard a melodic cue or a
tick about every half second.

| Event (trigger in `MatchPage.vue`)             | Old sound                                          | Verdict              | Why                                                                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any seat rolls (`rolled`)                      | dice-roll: 14 tonal synth rattles, 0.9 s, -23 LUFS | KEEP, change         | The one signature sound (§10 step 2). Now a real die recording, 0.57 s, 6 dB quieter, no pitched ring.                                                                                   |
| Rolled with no legal move (`rolled` + 800 ms)  | no-moves: falling marimba, -23.7 LUFS              | DELETE               | Fails §1: the board shows it and the turn passes anyway. It fired for every seat, and early in a game most rolls have no move, so the player heard a falling "error" line on most turns. |
| Turn passes to another seat (`turn`)           | turn-change: marimba A3 + reverb, every turn       | DELETE               | Fails §1: the seat plate shows whose turn it is. Most frequent tonal cue in the game (every 2-3 s with bots).                                                                            |
| Turn passes to me (`turn`, my seat)            | my-turn: kalimba A4-D5 + reverb, 0.85 s            | KEEP, change when    | The one real notification: the player may look away and the turn timer runs. Now two dry porcelain taps, 0.33 s. Silent on a bonus turn (6) and on the turn replayed after a reconnect.  |
| I tap my token (`onMove`)                      | token-select: porcelain tock + D6 ping             | KEEP, change         | Micro feedback for the player's own action; hides the server round trip. Now a 41 ms wooden tick, no ping.                                                                               |
| Every square a token hops (`onStep`, 140 ms)   | token-step: tick per square, -22.7 LUFS            | CHANGE to token-land | Fails §1 and §6: a 7 Hz tick train on every move of every player is texture, not feedback. Now one soft knock when the token arrives, 8 dB quieter: about 5 times fewer plays.           |
| A token is captured (`captured`)               | capture-win / capture-sad: marimba runs            | KEEP, change         | Real event, and the player may not be watching that part of the board. Now a wooden knock (the hit) + two short plucks. The set-down knock is skipped when a capture follows.            |
| Fresh game state (`state`, all tokens in yard) | game-start: kalimba arpeggio + chime               | KEEP, change         | Tells a player waiting in the lobby (maybe in another tab) that the match began. Now four tokens set on the board + one low pluck. Replaces my-turn when the first turn is mine.         |
| Game finished, I won (`finished`)              | win: marimba + kalimba + chimes, 1.8 s             | KEEP, change         | Once a game; the only hero sound. Now a 1.2 s pluck run, the loudest file in the set.                                                                                                    |
| Game finished, I did not win (`finished`)      | game-over: falling A4 F#4 E4 D4, 1.25 s            | KEEP, change         | Tells the result. Now three soft plucks that resolve to D, not a sad sting.                                                                                                              |

Count: 2 deleted, 1 changed to fire about 5 times less, 0 added.

Open findings (not changed here):

- ux-sound §6: `prefers-reduced-motion` does not mute sound by default.
- One file per sound: dice-roll repeats the same take every turn. Variants
  (Kenney has `die-throw-1..4`) need a small change in `use-sound.ts`.

## Sound list (same 10 names in every pack)

| Name              | Event in code (`MatchPage.vue`)                |
| ----------------- | ---------------------------------------------- |
| dice-roll         | `rolled`, any seat                             |
| token-select      | `onMove` (my tap)                              |
| token-land        | `onStep`, one hop after the last hop of a move |
| my-turn           | `turn` to my seat from another seat            |
| token-capture-win | `captured`, I am the active seat               |
| token-capture-sad | `captured`, the captured token is mine         |
| token-capture-wow | `captured`, anyone else (others, spectators)   |
| game-start        | `state` with every token in its yard           |
| win               | `finished`, I am first                         |
| game-over         | `finished`, I am not first                     |

Sources per sound: each pack's `CREDITS.md`.

## Decisions

- 2026-12-19 all: rewrote the set from scratch with the game-sfx and ux-sound
  skills; the user found the old marimba/kalimba set annoying.
- 2026-12-19 no-moves, turn-change: deleted (audit above).
- 2026-12-19 token-step -> token-land: one knock per move instead of one per
  square.
- 2026-12-19 my-turn: silent on bonus turns and reconnect replays; game-start
  covers the first turn.
- 2026-12-19 levels: moved the balance from the `VOLUME` map into the patches
  (LUFS ladder above), so the review page and the game sound the same.
- 2026-12-19 captures: knock raised and plucks low-passed at 4.5-5 kHz; in the
  first render the plucks covered the hit. Then captures, dice and game-start
  went 1-2 dB down: the capture knock peaked at -1.3 dBFS, the sharpest sound
  in normal play.
- 2026-12-19 all: the user rejected the synthesized Kenney + pluck set as "too
  digital". Built four packs from real Freesound CC0 recordings; the user chose
  `cinematic` as the default and asked for the other three as options in
  Settings.
- 2026-12-19 warm-cozy: reworked; the user asked for no digital effects in it.
- 2026-12-19 my-turn (all packs): rewritten as the same note twice. Before,
  cinematic (harp A4-D5 in capture-win, D5 alone in my-turn) and warm-cozy
  (G4-C5 inside the capture-win run E4 G4 C5) used the capture-win notes, and
  three packs played one single note that was easy to miss.
- 2026-12-19 captures (all packs): three cues instead of two, picked by
  `features/match/capture-cue.ts`. Before, everyone who did not capture heard
  the sad cue, also when two other players met. The user asked for joy for the
  attacker, a sad, losing effect for the captured player and a "wow" for the
  others, and found the knock "like a door": every capture now starts with two
  pieces clashing. capture-wow sits at -28 LUFS, under the player's own
  captures.
