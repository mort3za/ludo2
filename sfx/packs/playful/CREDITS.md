# Playful group: sources

All recordings are from Freesound, license CC0 1.0 (public domain,
https://creativecommons.org/publicdomain/zero/1.0/). Files in `sources/` are
trimmed mono 44.1 kHz WAV copies of the Freesound HQ previews. Only
`pizz-d5-from-e5-374507.wav` (pitched down 2 semitones, E5 to D5) and
`pizz-as4-from-a4-374501.wav` (pitched up 1 semitone, A4 to A#4) are processed
more, by resampling.

dice-roll is not a patch: `scripts/sounds/build-dice-roll.ts` builds it from `sources/dice-629982.wav`.

| File                        | Used in                                                 | Freesound id | Title                                                                      | Author    | URL                                                   | License |
| --------------------------- | ------------------------------------------------------- | ------------ | -------------------------------------------------------------------------- | --------- | ----------------------------------------------------- | ------- |
| dice-629982.wav             | dice-roll                                               | 629982       | Dice Rolling on Table                                                      | Flem0527  | https://freesound.org/people/Flem0527/sounds/629982/  | CC0     |
| bounce-646781.wav           | token-select                                            | 646781       | chess-piece-bounce.ogg                                                     | pbimal    | https://freesound.org/people/pbimal/sounds/646781/    | CC0     |
| click-351518.wav            | token-land                                              | 351518       | chess_move_on_alabaster.wav                                                | mh2o      | https://freesound.org/people/mh2o/sounds/351518/      | CC0     |
| handbell-d6-448501.wav      | my-turn, win, game-over                                 | 448501       | handbell_d.flac                                                            | Faranta   | https://freesound.org/people/Faranta/sounds/448501/   | CC0     |
| handbell-a6-448499.wav      | token-capture-win, win                                  | 448499       | handbell_a.flac                                                            | Faranta   | https://freesound.org/people/Faranta/sounds/448499/   | CC0     |
| pop-202230.wav              | token-capture-win                                       | 202230       | Pop sound                                                                  | deraj     | https://freesound.org/people/deraj/sounds/202230/     | CC0     |
| slide-whistle-882281.wav    | token-capture-sad                                       | 882281       | Slide Whistle Down                                                         | Qvantor   | https://freesound.org/people/Qvantor/sounds/882281/   | CC0     |
| board-start-546121.wav      | game-start                                              | 546121       | Board Start.mp3                                                            | el_boss   | https://freesound.org/people/el_boss/sounds/546121/   | CC0     |
| pizz-d4-374505.wav          | token-capture-wow, win, game-over                       | 374505       | Violin Section - pizzicato - D4 (VlnEns_Pizz_D3_v2_rr1.wav)                | sgossner  | https://freesound.org/people/sgossner/sounds/374505/  | CC0     |
| pizz-fs4-374508.wav         | token-capture-win, token-capture-wow, win, game-over    | 374508       | Violin Section - pizzicato - F4 (VlnEns_Pizz_F#3_v2_rr1.wav), sounds F#4   | sgossner  | https://freesound.org/people/sgossner/sounds/374508/  | CC0     |
| pizz-a4-374501.wav          | token-capture-win, game-start, win, game-over           | 374501       | Violin Section - pizzicato - A4 (VlnEns_Pizz_A3_v2_rr1.wav)                | sgossner  | https://freesound.org/people/sgossner/sounds/374501/  | CC0     |
| pizz-d5-from-e5-374507.wav  | token-capture-win, game-start, win                      | 374507       | Violin Section - pizzicato - E5 (VlnEns_Pizz_E4_v2_rr1.wav), pitched -2 st | sgossner  | https://freesound.org/people/sgossner/sounds/374507/  | CC0     |
| cheer-752709.wav            | win                                                     | 752709       | Voice_Crowd_Small_Expression_Applause_Cheer_Stereo                         | Nox_Sound | https://freesound.org/people/Nox_Sound/sounds/752709/ | CC0     |
| clash-546120.wav            | token-capture-win, token-capture-sad, token-capture-wow | 546120       | Piece Capture.mp3                                                          | el_boss   | https://freesound.org/people/el_boss/sounds/546120/   | CC0     |
| pizz-as4-from-a4-374501.wav | token-capture-wow                                       | 374501       | Violin Section - pizzicato - A4 (VlnEns_Pizz_A3_v2_rr1.wav), pitched +1 st | sgossner  | https://freesound.org/people/sgossner/sounds/374501/  | CC0     |

Per sound:

- dice-roll ← 629982, "Dice Rolling on Table", Flem0527, https://freesound.org/people/Flem0527/sounds/629982/, CC0
- token-select ← 646781, "chess-piece-bounce.ogg", pbimal, https://freesound.org/people/pbimal/sounds/646781/, CC0
- token-land ← 351518, "chess_move_on_alabaster.wav", mh2o, https://freesound.org/people/mh2o/sounds/351518/, CC0
- my-turn ← 448501, "handbell_d.flac", Faranta, https://freesound.org/people/Faranta/sounds/448501/, CC0
- token-capture-win ← 546120, "Piece Capture.mp3", el_boss, https://freesound.org/people/el_boss/sounds/546120/, CC0 + 202230, "Pop sound", deraj, https://freesound.org/people/deraj/sounds/202230/, CC0 + 374508, 374501, 374507 (sgossner, CC0) + 448499, "handbell_a.flac", Faranta, https://freesound.org/people/Faranta/sounds/448499/, CC0
- token-capture-sad ← 546120 (el_boss, CC0) + 882281, "Slide Whistle Down", Qvantor, https://freesound.org/people/Qvantor/sounds/882281/, CC0
- token-capture-wow ← 546120 (el_boss, CC0) + 374505, 374508, 374501 raised 1 st (sgossner, CC0)
- game-start ← 546121, "Board Start.mp3", el_boss, https://freesound.org/people/el_boss/sounds/546121/, CC0 + 374501, 374507 (sgossner, CC0)
- win ← 374505, 374508, 374501, 374507 (sgossner, CC0) + 448501, 448499 (Faranta, CC0) + 752709, "Voice_Crowd_Small_Expression_Applause_Cheer_Stereo", Nox_Sound, https://freesound.org/people/Nox_Sound/sounds/752709/, CC0
- game-over ← 374501, 374508, 374505 (sgossner, CC0) + 448501 (Faranta, CC0)

How the two capture cuts were made (raw = Freesound HQ preview in `/tmp/ludo-sfx-fs/playful/`):

```bash
# clash-546120.wav: from the onset, 0.2 s, 60 ms fade-out
ffmpeg -y -ss 0.009 -t 0.2 -i 546120_Piece_Capture_mp3.ogg \
  -af "aformat=channel_layouts=mono,aresample=44100,afade=t=in:d=0.002,afade=t=out:st=0.14:d=0.06" \
  -c:a pcm_s16le sources/clash-546120.wav
# pizz-as4-from-a4-374501.wav: the A4 cut raised 100 cents by playback rate
ffmpeg -y -i sources/pizz-a4-374501.wav \
  -af "aformat=channel_layouts=mono,aresample=44100,asetrate=44100*1.0594630943592953,aresample=44100" \
  -c:a pcm_s16le sources/pizz-as4-from-a4-374501.wav
```
