#!/usr/bin/env bash
# Collects the rendered parts, builds a contact sheet or the finished film
set -euo pipefail; mkdir -p pub; cat parts/log*.txt > pub/log.txt || true
if [ "$1" = stills ]; then
  cp parts/f*.png pub/ 2>/dev/null || true; cd pub
  for f in f*.png; do [ -e "$f" ] || continue; ffmpeg -y -v error -i "$f" -q:v 2 "${f%.png}.jpg"; rm "$f"; done
  n=$(ls f*.jpg 2>/dev/null | wc -l); [ "$n" -gt 0 ] && ffmpeg -y -v error -pattern_type glob -i 'f*.jpg' -vf "scale=800:-2,tile=3x$(( (n+2)/3 )):padding=6" -frames:v 1 -q:v 3 sheet.jpg
else
  ls parts/c*.mkv | sort | sed "s/.*/file '&'/" > list.txt; want=$(node -p "const j=require('./job.json');Math.ceil(((j.to??1800)-(j.from??0))/(j.step??1))")
  ffmpeg -y -v error -f concat -safe 0 -i list.txt -c copy joined.mkv
  got=$(ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 joined.mkv | tr -dc 0-9); echo "frames wanted $want got $got" | tee -a pub/log.txt; [ "$want" = "$got" ]
  fps=$(node -p "60/(require('./job.json').step??1)"); crf=$(node -p "require('./job.json').outcrf??15"); A=(); [ -f audio/stereo.wav ] && A=(-i audio/stereo.wav -c:a aac -b:a 320k -map 0:v -map 1:a)
  ffmpeg -y -v error -r "$fps" -i joined.mkv "${A[@]}" -c:v libx264 -preset slow -crf "$crf" -maxrate 60M -bufsize 120M -pix_fmt yuv420p -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 -r "$fps" -movflags +faststart -t 30 pub/LANDFALL.mp4
  ffmpeg -y -v error -i audio/surround.wav -c:a ac3 -b:a 640k -t 30 pub/surround.ac3
  ffmpeg -y -v error -i pub/LANDFALL.mp4 -vf "fps=2,scale=480:-2,tile=8x8" -frames:v 1 -q:v 3 pub/sheet.jpg
  # GitHub refuses files over 100 MB; tools/wait.sh joins the pieces again
  (cd pub && sha256sum LANDFALL.mp4 > LANDFALL.sha256 && split -b 90M -d LANDFALL.mp4 LANDFALL.mp4.part && rm LANDFALL.mp4)
fi
ls -la pub 2>/dev/null || ls -la
