#!/usr/bin/env bash
# Waits for GitHub Actions to publish the output of the current commit, then downloads it to $1
sha=$(git rev-parse HEAD); d=$1; for k in $(seq 1 ${2:-170}); do
 rm -rf "$d.tmp"; if git clone -q --depth 1 --single-branch -b trailer-out "$(git remote get-url origin)" "$d.tmp" 2>/dev/null && [ "$(cat "$d.tmp/SHA")" = "$sha" ]; then rm -rf "$d"; mv "$d.tmp" "$d"; echo "ready $sha"; ls "$d"; exit 0; fi; sleep 20; done; echo timeout; exit 1
