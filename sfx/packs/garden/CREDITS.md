# Garden group: sources

All recordings are Freesound, Creative Commons 0 (public domain). Each file in
`sources/` is a mono 44.1 kHz cut of the Freesound HQ preview
(`ffmpeg -i <preview> -ss <cut start> -t <cut length> -ac 1 -ar 44100 -c:a pcm_s24le`).
No synth layers. The patches crop further with `start` / `length`.
A cut with a pitch shift (marked "N cents") changes the playback rate, as in
`sfx/packs/cinematic/prepare.sh`:
`ffmpeg -i <preview> -ss <start> -t <length> -af "aformat=channel_layouts=mono,aresample=44100,asetrate=44100*2^(N/1200),aresample=44100,afade=t=in:d=0.001,areverse,afade=t=in:d=0.02,areverse" -ac 1 -ar 44100 -c:a pcm_s24le <out>`.
The three captures share one hit: `stone-clack_475287.wav`.

dice-roll is not a patch: `scripts/sounds/build-dice-roll.ts` builds it from `sources/dice-roll_558204.wav`.

- dice-roll ← `dice-roll_558204.wav` (cut 0.26 s +0.80 s): Freesound 558204, "GAMEMisc_Dice Roll On Wood_Jaku5.wav" by jakubp.jp, https://freesound.org/people/jakubp.jp/sounds/558204/, CC0
- token-land ← `gostone-a_588317.wav` (cut 6.15 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- game-start ← `gostone-b_588317.wav` (cut 0.09 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- game-start ← `gostone-c_588317.wav` (cut 2.71 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- token-select, game-start ← `gostone-d_588317.wav` (cut 1.36 s +0.45 s): Freesound 588317, "GoStoneSounds.ogg" by billhails2, https://freesound.org/people/billhails2/sounds/588317/, CC0
- my-turn ← `blackbird-note_189536.wav` (cut 0.69 s +0.45 s): Freesound 189536, "Turdus_merula_21.wav" by tinga, https://freesound.org/people/tinga/sounds/189536/, CC0
- win ← `blackbird-song_189532.wav` (cut 0 s +1.74 s): Freesound 189532, "Turdus_merula_29.wav" by tinga, https://freesound.org/people/tinga/sounds/189532/, CC0
- win ← `bamboo-chimes_587294.wav` (cut 1.96 s +1.55 s): Freesound 587294, "bamboo wind chimes.wav" by laffik, https://freesound.org/people/laffik/sounds/587294/, CC0
- game-start ← `bamboo-knock_66220.wav` (cut 0 s +0.31 s): Freesound 66220, "bamboo1.wav" by PercussionFiend, https://freesound.org/people/PercussionFiend/sounds/66220/, CC0
- game-over ← `chime_398496.wav` (cut 0 s +2.55 s): Freesound 398496, "wind chimes - single 04.wav" by Anthousai, https://freesound.org/people/Anthousai/sounds/398496/, CC0
- game-over ← `breeze_865353.wav` (cut 3.0 s +2.5 s): Freesound 865353, "26.07.17- Wind in Tree Leaves" by Valerie-Vivegnis, https://freesound.org/people/Valerie-Vivegnis/sounds/865353/, CC0
- token-capture-win, token-capture-sad, token-capture-wow ← `stone-clack_475287.wav` (cut 2.575 s +0.20 s, 0 cents): Freesound 475287, "Peeble_On_Peeble.wav" by Kragnour, https://freesound.org/people/Kragnour/sounds/475287/, CC0
- token-capture-win ← `water-bloop-down2_683102.wav` (cut 0.07 s +0.25 s, -200 cents), `water-bloop_683102.wav` (cut 0.07 s +0.25 s, 0 cents), `water-bloop-up3_683102.wav` (cut 0.07 s +0.25 s, +300 cents): Freesound 683102, "water drop" by florianreichelt, https://freesound.org/people/florianreichelt/sounds/683102/, CC0
- token-capture-sad ← `lure-plop-down3_853279.wav` (cut 0 s +0.38 s, -300 cents): Freesound 853279, "Fishing Lure Plop Water - Game SFX (2 or 2)" by el_boss, https://freesound.org/people/el_boss/sounds/853279/, CC0
- token-capture-sad ← `plop-down2_530359.wav` (cut 0 s +0.33 s, -200 cents): Freesound 530359, "Water.wav" by danielpodlovics, https://freesound.org/people/danielpodlovics/sounds/530359/, CC0
- token-capture-wow ← `wren-trill_683401.wav` (cut 2.28 s +0.62 s, 0 cents): Freesound 683401, "wren1.wav" by Joker313, https://freesound.org/people/Joker313/sounds/683401/, CC0
