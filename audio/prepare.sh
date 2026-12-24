#!/bin/sh
# Trim and balance the Sound recordings for offline playback.
set -eu
cd "$(dirname "$0")"
clip(){
 ffmpeg -v error -y -ss "$2" -to "$3" -i "originals/$1.wav" -map_metadata -1 -af "$4" -ar 44100 -c:a libmp3lame -b:a "$5"k "$6.mp3"
}
clip score 0 86 'highpass=f=24,acompressor=threshold=0.034:ratio=3.4:attack=15:release=475:makeup=2.75,alimiter=limit=.87:level=0:latency=1,afade=t=out:st=83.5:d=2.5' 160 score
clip beds 0.6 11.7 'highpass=f=60,volume=34dB' 96 wind
clip beds 12.3 20.85 'highpass=f=180,volume=6dB' 128 grit
clip beds 22.25 31.9 'highpass=f=29,volume=-6dB' 112 ground
clip rush 0.1 12.85 'highpass=f=75,volume=4dB' 112 air
clip hits 0 3 'afade=t=out:st=2.6:d=0.4' 144 launch
clip hits 3.99 6.75 'afade=t=out:st=2.4:d=0.35' 144 dive
clip hits 8.065 10.9 'afade=t=out:st=2.3:d=0.5' 144 impact
clip hits 12.175 15.15 'volume=6dB,afade=t=out:st=2.5:d=0.45' 144 call
