#!/usr/bin/env bash
# Waits for GitHub Actions to publish the output of the current commit, then downloads it.  wait.sh <dir> [minutes] [branch]
sha=$(git rev-parse HEAD); d=$1; b=${3:-trailer-out}; url=$(git remote get-url origin); last=
for k in $(seq 1 ${2:-60}); do ref=$(git ls-remote "$url" "refs/heads/$b" | cut -f1)
 if [ -n "$ref" ] && [ "$ref" != "$last" ]; then rm -rf "$d.tmp"; if git clone -q --depth 1 --single-branch -b "$b" "$url" "$d.tmp"; then last=$ref
  if [ "$(cat "$d.tmp/SHA")" = "$sha" ]; then rm -rf "$d"; mv "$d.tmp" "$d"; cd "$d"; if ls LANDFALL.mp4.part* >/dev/null 2>&1; then cat LANDFALL.mp4.part* > LANDFALL.mp4 && sha256sum -c LANDFALL.sha256 && rm LANDFALL.mp4.part*; fi; echo "ready $sha"; ls; exit 0; fi; fi; fi
 sleep 60; done; echo timeout; exit 1
