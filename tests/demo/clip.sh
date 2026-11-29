#!/usr/bin/env bash
# Encodes the raw recording from tests/demo/record.mjs into the clip the site serves.
#
#   tests/demo/record.mjs                 writes test-results/demo/*.webm (1280 by 800)
#   tests/demo/clip.sh <that webm>        writes public/demo/comments-inbox.{mp4,webm} and the poster
#
# The raw recording starts on an empty frame and the app's list is drawn by 0.8 s, so the clip opens
# there. It ends on the sent DM at 34.2 s. The page is drawn at 90% zoom in a 1280 by 800 viewport,
# so the app itself fills the top 720 pixels: the crop drops the empty canvas below it, and the clip
# is 1280 by 720 (16 by 9) with no scaling and no distortion.
set -euo pipefail

raw=${1:?usage: tests/demo/clip.sh <raw webm from tests/demo/record.mjs>}
out=public/demo
start=1.4
end=34.0
poster_at=12.1

mkdir -p "$out"

ffmpeg -y -v error -ss "$start" -to "$end" -i "$raw" -vf "crop=1280:720:0:0" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -an -movflags +faststart \
  "$out/comments-inbox.mp4"

ffmpeg -y -v error -ss "$start" -to "$end" -i "$raw" -vf "crop=1280:720:0:0" \
  -c:v libvpx-vp9 -crf 36 -b:v 0 -row-mt 1 -deadline good -cpu-used 2 -an \
  "$out/comments-inbox.webm"

# A still of the comment reply: the first surface the clip shows.
ffmpeg -y -v error -ss "$poster_at" -i "$out/comments-inbox.mp4" -frames:v 1 -q:v 3 \
  "$out/comments-inbox-poster.jpg"

ls -l "$out"
