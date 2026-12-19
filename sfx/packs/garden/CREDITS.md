# Garden group: sources

All recordings are Freesound, Creative Commons 0 (public domain). Each file in
`sources/` is a mono 44.1 kHz cut of the Freesound HQ preview
(`ffmpeg -i <preview> -ss <cut start> -t <cut length> -ac 1 -ar 44100 -c:a pcm_s24le`).
No synth layers. The patches crop further with `start` / `length`.

dice-roll is not a patch: `scripts/sounds/build-dice-roll.ts` builds it from `sources/dice-roll_558204.wav`.

- dice-roll ← `dice-roll_558204.wav` (cut 0.26 s +0.80 s): Freesound 558204, "GAMEMisc_Dice Roll On Wood_Jaku5.wav" by jakubp.jp, https://freesound.org/people/jakubp.jp/sounds/558204/, CC0
- token-land ← `gostone-a_588317.wav` (cut 6.15 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- game-start ← `gostone-b_588317.wav` (cut 0.09 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- game-start, token-capture-sad ← `gostone-c_588317.wav` (cut 2.71 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- token-select, game-start ← `gostone-d_588317.wav` (cut 1.36 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- token-capture-win ← `pebble-clack_734669.wav` (cut 5.44 s +0.40 s): Freesound 734669, "Stone - Throwing pebbles" by Vrymaa, https://freesound.org/people/Vrymaa/sounds/734669/, CC0
- token-capture-win ← `water-drop_166322.wav` (cut 0.22 s +0.55 s): Freesound 166322, "Water_drop_8.wav" by deleted_user_2104797, https://freesound.org/people/deleted_user_2104797/sounds/166322/, CC0
- token-capture-sad ← `plop_530359.wav` (cut 0 s +0.33 s): Freesound 530359, "Water.wav" by danielpodlovics, https://freesound.org/people/danielpodlovics/sounds/530359/, CC0
- my-turn ← `blackbird-note_189536.wav` (cut 0.69 s +0.45 s): Freesound 189536, "Turdus_merula_21.wav" by tinga, https://freesound.org/people/tinga/sounds/189536/, CC0
- win ← `blackbird-song_189532.wav` (cut 0 s +1.74 s): Freesound 189532, "Turdus_merula_29.wav" by tinga, https://freesound.org/people/tinga/sounds/189532/, CC0
- win ← `bamboo-chimes_587294.wav` (cut 1.96 s +1.55 s): Freesound 587294, "bamboo wind chimes.wav" by laffik, https://freesound.org/people/laffik/sounds/587294/, CC0
- game-start ← `bamboo-knock_66220.wav` (cut 0 s +0.31 s): Freesound 66220, "bamboo1.wav" by PercussionFiend, https://freesound.org/people/PercussionFiend/sounds/66220/, CC0
- game-over ← `chime_398496.wav` (cut 0 s +2.55 s): Freesound 398496, "wind chimes - single 04.wav" by Anthousai, https://freesound.org/people/Anthousai/sounds/398496/, CC0
- game-over ← `breeze_865353.wav` (cut 3.0 s +2.5 s): Freesound 865353, "26.07.17- Wind in Tree Leaves" by Valerie-Vivegnis, https://freesound.org/people/Valerie-Vivegnis/sounds/865353/, CC0
