#!/usr/bin/env bash
# Rebuild sources/ from the raw Freesound downloads (CC0, see CREDITS.md).
# Each cut: mono, 44.1 kHz, trimmed to just before the onset, 2 ms fade-in,
# fade-out at the end, and (for notes) a playback-rate shift to concert pitch
# in D major. Shifts are in cents and never pass +-300 (3 semitones).
# Usage: prepare.sh [download folder]   (default /tmp/ludo-sfx-fs/cinematic)
set -euo pipefail
RAW="${1:-/tmp/ludo-sfx-fs/cinematic}"
OUT="$(cd "$(dirname "$0")" && pwd)/sources"
mkdir -p "$OUT"

# cut <raw file> <out name> <start s> <length s> <fade-out s> <cents>
cut() {
  local src="$RAW/$1" name="$2" ss="$3" len="$4" fo="$5" cents="$6"
  local r; r=$(python3 -c "print(2 ** ($cents / 1200))")
  local fst; fst=$(python3 -c "print(max(0.0, $len / $r - $fo))")
  ffmpeg -hide_banner -loglevel error -y -ss "$ss" -t "$len" -i "$src" \
    -af "aformat=channel_layouts=mono,aresample=44100,asetrate=44100*$r,aresample=44100,afade=t=in:d=0.002,afade=t=out:st=$fst:d=$fo" \
    -c:a pcm_s16le "$OUT/$name.wav"
}

# wood: die, pieces, knocks (no pitch change)
cut 572660_Dice1_wav.ogg                    die-throw          0.512 0.80 0.22 0
cut 546119_Piece_Placement_mp3.ogg          piece-place        0.005 0.10 0.04 0
cut 546120_Piece_Capture_mp3.ogg            piece-set          0.008 0.22 0.08 0
cut 546121_Board_Start_mp3.ogg              pieces-scatter     0.036 0.57 0.15 0
cut 467282_Chess_Pieces_hitting_wooden_board_wav.ogg pieces-clash 0.000 0.11 0.04 0  # first hit only

# harp (Versilian Chamber Orchestra 2 CE, real concert harp); measured tuning in brackets
cut 373563_Harp_C5_KSHarp_C5_mf_wav.ogg      harp-A4            0.023 2.6 1.2 -292  # C5 (-8c) -> A4
cut 373568_Harp_E5_KSHarp_E5_mf_wav.ogg      harp-D5            0.022 2.4 1.2 -188  # E5 (-12c) -> D5
cut 373565_Harp_D4_KSHarp_D4_mf_wav.ogg      harp-D4            0.023 3.0 1.4 13    # D4 (-13c)
cut 373570_Harp_E_4_KSHarp_F4_mf_wav.ogg     harp-F#4           0.012 3.0 1.4 99    # F4 (+1c) -> F#4
cut 373563_Harp_C5_KSHarp_C5_mf_wav.ogg      harp-A#4           0.023 2.0 1.0 -192  # C5 (-8c) -> A#4 (wow only)
cut 373573_Harp_F_5_KSHarp_G5_mf_wav.ogg     harp-F#5           0.019 2.0 1.0 -100  # G5 (0c) -> F#5
cut 373566_Harp_D6_KSHarp_D6_mf_wav.ogg      harp-D6            0.018 2.0 1.0 0     # D6 (0c)
cut 610703_Good_answer_harp_glissando_wav.ogg harp-gliss-D      0.004 2.4 0.8 195   # C major gliss E4-C6 (+5c) -> D major

# strings (VSCO 2 CE sections): sustained notes, cut past the slow bow onset
cut 372819_Cello_Section_vibrato_sustain_D3_susvib_.ogg  cello-D3   0.20 3.0 0.8 -5  # D3 (+5c)
cut 372814_Cello_Section_vibrato_sustain_A3_susvib_.ogg  cello-A3   0.20 2.0 0.6 8   # A3 (-8c)
cut 374578_Violin_Section_vibrato_sustain_A4_VlnEns.ogg  violins-A4 0.30 3.0 0.8 0   # A4 (+1c)
cut 374585_Violin_Section_vibrato_sustain_F4_VlnEns.ogg  violins-F#4 0.25 3.0 0.8 0  # F#4 (-1c)
cut 372723_Cello_Section_tight_pizzicato_A3_pizzT_A.ogg  pizz-A3    0.003 0.9 0.4 8   # A3 (-8c)
cut 372723_Cello_Section_tight_pizzicato_A3_pizzT_A.ogg  pizz-F#3   0.003 0.9 0.4 -292 # A3 -> F#3
cut 372728_Cello_Section_tight_pizzicato_D3_pizzT_D.ogg  pizz-D3    0.004 0.9 0.4 0   # D3 (0c)
