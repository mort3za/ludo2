# Playful group: sources

All recordings are from Freesound, license CC0 1.0 (public domain,
https://creativecommons.org/publicdomain/zero/1.0/). Files in `sources/` are
trimmed mono 44.1 kHz WAV copies of the Freesound HQ previews. Only
`pizz-d5-from-e5-374507.wav` is processed more: pitched down 2 semitones
(E5 to D5) by resampling.

dice-roll is not a patch: `scripts/sounds/build-dice-roll.ts` builds it from `sources/dice-629982.wav`.

| File                       | Used in                    | Freesound id | Title                                                                      | Author    | URL                                                   | License |
| -------------------------- | -------------------------- | ------------ | -------------------------------------------------------------------------- | --------- | ----------------------------------------------------- | ------- |
| dice-629982.wav            | dice-roll                  | 629982       | Dice Rolling on Table                                                      | Flem0527  | https://freesound.org/people/Flem0527/sounds/629982/  | CC0     |
| bounce-646781.wav          | token-select               | 646781       | chess-piece-bounce.ogg                                                     | pbimal    | https://freesound.org/people/pbimal/sounds/646781/    | CC0     |
| click-351518.wav           | token-land                 | 351518       | chess_move_on_alabaster.wav                                                | mh2o      | https://freesound.org/people/mh2o/sounds/351518/      | CC0     |
| handbell-d6-448501.wav     | my-turn, win, game-over    | 448501       | handbell_d.flac                                                            | Faranta   | https://freesound.org/people/Faranta/sounds/448501/   | CC0     |
| handbell-a6-448499.wav     | token-capture-win, win     | 448499       | handbell_a.flac                                                            | Faranta   | https://freesound.org/people/Faranta/sounds/448499/   | CC0     |
| pop-202230.wav             | token-capture-win          | 202230       | Pop sound                                                                  | deraj     | https://freesound.org/people/deraj/sounds/202230/     | CC0     |
| slide-whistle-882281.wav   | token-capture-sad          | 882281       | Slide Whistle Down                                                         | Qvantor   | https://freesound.org/people/Qvantor/sounds/882281/   | CC0     |
| board-start-546121.wav     | game-start                 | 546121       | Board Start.mp3                                                            | el_boss   | https://freesound.org/people/el_boss/sounds/546121/   | CC0     |
| pizz-d4-374505.wav         | win, game-over             | 374505       | Violin Section - pizzicato - D4 (VlnEns_Pizz_D3_v2_rr1.wav)                | sgossner  | https://freesound.org/people/sgossner/sounds/374505/  | CC0     |
| pizz-fs4-374508.wav        | win, game-over             | 374508       | Violin Section - pizzicato - F4 (VlnEns_Pizz_F#3_v2_rr1.wav), sounds F#4   | sgossner  | https://freesound.org/people/sgossner/sounds/374508/  | CC0     |
| pizz-a4-374501.wav         | game-start, win, game-over | 374501       | Violin Section - pizzicato - A4 (VlnEns_Pizz_A3_v2_rr1.wav)                | sgossner  | https://freesound.org/people/sgossner/sounds/374501/  | CC0     |
| pizz-d5-from-e5-374507.wav | game-start, win            | 374507       | Violin Section - pizzicato - E5 (VlnEns_Pizz_E4_v2_rr1.wav), pitched -2 st | sgossner  | https://freesound.org/people/sgossner/sounds/374507/  | CC0     |
| cheer-752709.wav           | win                        | 752709       | Voice_Crowd_Small_Expression_Applause_Cheer_Stereo                         | Nox_Sound | https://freesound.org/people/Nox_Sound/sounds/752709/ | CC0     |

Per sound:

- dice-roll ← 629982, "Dice Rolling on Table", Flem0527, https://freesound.org/people/Flem0527/sounds/629982/, CC0
- token-select ← 646781, "chess-piece-bounce.ogg", pbimal, https://freesound.org/people/pbimal/sounds/646781/, CC0
- token-land ← 351518, "chess_move_on_alabaster.wav", mh2o, https://freesound.org/people/mh2o/sounds/351518/, CC0
- my-turn ← 448501, "handbell_d.flac", Faranta, https://freesound.org/people/Faranta/sounds/448501/, CC0
- token-capture-win ← 202230, "Pop sound", deraj, https://freesound.org/people/deraj/sounds/202230/, CC0 + 448499, "handbell_a.flac", Faranta, https://freesound.org/people/Faranta/sounds/448499/, CC0
- token-capture-sad ← 882281, "Slide Whistle Down", Qvantor, https://freesound.org/people/Qvantor/sounds/882281/, CC0
- game-start ← 546121, "Board Start.mp3", el_boss, https://freesound.org/people/el_boss/sounds/546121/, CC0 + 374501, 374507 (sgossner, CC0)
- win ← 374505, 374508, 374501, 374507 (sgossner, CC0) + 448501, 448499 (Faranta, CC0) + 752709, "Voice_Crowd_Small_Expression_Applause_Cheer_Stereo", Nox_Sound, https://freesound.org/people/Nox_Sound/sounds/752709/, CC0
- game-over ← 374501, 374508, 374505 (sgossner, CC0) + 448501 (Faranta, CC0)
