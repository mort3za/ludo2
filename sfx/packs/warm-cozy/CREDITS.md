# warm-cozy: sources (v2)

All recordings are Creative Commons 0 (public domain), from Freesound, downloaded
as HQ previews. CC0 needs no attribution; this list keeps each file traceable.
`prepare.sh` rebuilds `sources/` from the raw downloads: mono, 44.1 kHz, -6 dB
plain gain, trim to the onset, short fades. No pitch change, no EQ, no reverb.

dice-roll is not a patch: `scripts/sounds/build-dice-roll.ts` builds it from `sources/die-roll.wav` (cut, fade, place, level only; the knock files are a fallback that is not used).

- piano-C3.wav (game-start, win, game-over) ← 794429, "Upright Piano Remeau 8 C3", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794429/, CC0
- piano-C4.wav (token-capture-wow, game-start, win, game-over) ← 794435, "Upright Piano Remeau up close XY - C4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794435/, CC0
- piano-E4.wav (token-capture-wow, game-start, win, game-over) ← 794459, "Upright Piano Remeau up close XY - E4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794459/, CC0
- piano-G4.wav (token-capture-win, token-capture-sad, game-start, win, game-over) ← 794463, "Upright Piano Remeau up close XY - G4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794463/, CC0
- piano-A4.wav (game-over) ← 794432, "Upright Piano Remeau up close XY - A4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794432/, CC0
- piano-F4.wav (token-capture-sad) ← 794461, "Upright Piano Remeau up close XY - F4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794461/, CC0
- piano-F#4.wav (token-capture-sad) ← 794460, "Upright Piano Remeau up close XY - F#4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794460/, CC0
- piano-G#4.wav (token-capture-wow) ← 794462, "Upright Piano Remeau up close XY - G#4", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794462/, CC0
- piano-C5.wav (my-turn, token-capture-win, game-start, win) ← 794436, "Upright Piano Remeau up close XY - C5", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794436/, CC0
- piano-E5.wav (token-capture-win, win) ← 794373, "Upright Piano Remeau 15 E5", Sadiquecat, https://freesound.org/people/Sadiquecat/sounds/794373/, CC0
- die-roll.wav (dice-roll) ← 869924, "Dice 8", CAT-FOX_ALEX, https://freesound.org/people/CAT-FOX_ALEX/sounds/869924/, CC0
- knock-light.wav (token-select), knock-firm.wav (dice-roll fallback, not played), knock-double.wav (game-start) ← 645927, "knocking.wav", Yoshicakes77, https://freesound.org/people/Yoshicakes77/sounds/645927/, CC0
- piece-set.wav (token-land) ← 801349, "Chess piece setting 1", Alnotreally, https://freesound.org/people/Alnotreally/sounds/801349/, CC0
- piece-clack.wav (token-capture-win, token-capture-sad, token-capture-wow) ← 467282, "Chess Pieces hitting wooden board.wav", XfiXy8, https://freesound.org/people/XfiXy8/sounds/467282/, CC0

The piano notes are one Remeau upright in a living room (Thuir, France), one
night, one pair of XY mics: "up close" = above the keys, the others = player
position. The whole piano is 3-13 cents flat of A440, so the notes are in tune
with each other as recorded. Some Freesound titles name the wrong note
("C#4" is C#5, "C2" is C3, "E3" is E4); every used note was measured.
