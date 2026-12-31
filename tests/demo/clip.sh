#!/usr/bin/env bash
# Encodes the raw recording from tests/demo/record.mjs into the clip the site serves.
#
#   tests/demo/record.mjs                 writes test-results/demo/*.webm (1280 by 720)
#   tests/demo/clip.sh <that webm>        writes public/demo/comments-inbox.{mp4,webm} and the poster
#
# The raw recording starts on an empty frame and the app's list is drawn by 1.3 s, so the clip opens
# there. It ends on the sent DM at 38.2 s. The page is recorded at 1440 by 810 and scaled to 1280 by 720,
# so the whole app, footer included, is already 16 by 9 and needs no crop or scaling.
set -euo pipefail

raw=${1:?usage: tests/demo/clip.sh <raw webm from tests/demo/record.mjs>}
out=public/demo
start=1.4
end=38.2
poster_at=10.1

mkdir -p "$out"

ffmpeg -y -v error -ss "$start" -to "$end" -i "$raw" \
  -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -an -movflags +faststart \
  "$out/comments-inbox.mp4"

ffmpeg -y -v error -ss "$start" -to "$end" -i "$raw" \
  -c:v libvpx-vp9 -crf 36 -b:v 0 -row-mt 1 -deadline good -cpu-used 2 -an \
  "$out/comments-inbox.webm"

# A still of the comment reply: the first surface the clip shows.
ffmpeg -y -v error -ss "$poster_at" -i "$out/comments-inbox.mp4" -frames:v 1 -q:v 3 \
  "$out/comments-inbox-poster.jpg"

ls -l "$out"
