#!/usr/bin/env bash
set -eu
frames=$(mktemp -d)
trap 'rm -rf "$frames"' EXIT
WIDTH=1280 HEIGHT=720 PREFIX="$frames/frame" bash check.sh --record
ffmpeg -y -loglevel error -framerate 24 -i "$frames/frame%d.jpg" -f s16le -ar 48000 -ac 2 -i "$frames/frame.pcm" -af "afade=t=out:st=10.58:d=0.42" -c:a aac -b:a 192k -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart crossing.mp4
