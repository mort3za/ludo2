#!/usr/bin/env bash
# Rebuild sources/ from the raw Freesound downloads (CC0, see CREDITS.md).
# Each cut: mono, 44.1 kHz, -6 dB of plain gain (the HQ previews decode above
# full scale), trimmed to 1 ms before the onset, 1 ms fade-in, fade-out at the
# end. No pitch change, no EQ, no reverb, no denoise: the patches only trim,
# fade and set the level (see each patch's description).
# Usage: prepare.sh [download folder]   (default /tmp/ludo-sfx-fs/warm-cozy-v2)
set -euo pipefail
RAW="${1:-/tmp/ludo-sfx-fs/warm-cozy-v2}"
OUT="$(cd "$(dirname "$0")" && pwd)/sources"
mkdir -p "$OUT"

# cut <raw file> <out name> <start s> <length s> <fade-out s>
cut() {
  local src="$RAW/$1" name="$2" ss="$3" len="$4" fo="$5"
  local fst; fst=$(python3 -c "print(max(0.0, $len - $fo))")
  ffmpeg -hide_banner -loglevel error -y -ss "$ss" -t "$len" -i "$src" \
    -af "aformat=channel_layouts=mono,aresample=44100,volume=-6dB,afade=t=in:d=0.001,afade=t=out:st=$fst:d=$fo" \
    -c:a pcm_s16le "$OUT/$name.wav"
}

# Upright piano (Remeau, living room, Sadiquecat). The whole piano sits 3-13
# cents flat of A440, so the notes are in tune with each other as recorded.
# Measured tuning in brackets. "close" = XY mic above the keys, "player" = the
# same mics at the player's position (the close set only covers C4-C5).
cut 794429_Upright_Piano_Remeau_8_C3.ogg               piano-C3 0.0067 3.0 1.0  # player (-3c)
cut 794435_Upright_Piano_Remeau_up_close_XY_C4.ogg     piano-C4 0.0000 3.0 1.0  # close  (-12c)
cut 794459_Upright_Piano_Remeau_up_close_XY_E4.ogg     piano-E4 0.0084 3.0 1.0  # close  (-11c)
cut 794463_Upright_Piano_Remeau_up_close_XY_G4.ogg     piano-G4 0.0006 3.0 1.0  # close  (-9c)
cut 794432_Upright_Piano_Remeau_up_close_XY_A4.ogg     piano-A4 0.0012 3.0 1.0  # close  (-10c)
cut 794461_Upright_Piano_Remeau_up_close_XY_F4.ogg     piano-F4 0.0067 3.0 1.0  # close  (-6c)
cut 794460_Upright_Piano_Remeau_up_close_XY_F_4.ogg    piano-F#4 0.0036 3.0 1.0 # close  (-5c)
cut 794462_Upright_Piano_Remeau_up_close_XY_G_4.ogg    piano-G#4 0.0003 3.0 1.0 # close  (-4c)
cut 794436_Upright_Piano_Remeau_up_close_XY_C5.ogg     piano-C5 0.0031 3.0 1.0  # close  (-5c)
cut 794373_Upright_Piano_Remeau_15_E5.ogg              piano-E5 0.0001 3.0 1.0  # player (-13c)

# A twenty-sided die dropped and rolled on a wooden desk (CAT-FOX_ALEX).
cut 869924_Dice_8.ogg                                  die-roll 0.0050 0.80 0.20

# Knuckles on one wooden table (Yoshicakes77): three knocks of one take.
cut 645927_knocking_wav.ogg                            knock-light  1.0092 0.07 0.03
cut 645927_knocking_wav.ogg                            knock-firm   0.6872 0.16 0.06
cut 645927_knocking_wav.ogg                            knock-double 0.5225 0.34 0.12

# A felt-based chess queen set down on a wooden board (Alnotreally).
cut 801349_Chess_piece_setting_1.ogg                   piece-set    2.5252 0.20 0.08

# Two wooden chess pieces knocked together over a wooden board (XfiXy8): the
# first clack of the take, cut before the second one lands.
cut 467282_Chess_Pieces_hitting_wooden_board_wav.ogg   piece-clack  0.0059 0.11 0.04
