#!/usr/bin/env bash
# Build the static (serverless) version of the visualizer into _site/.
# All metrics run in the browser via app/static/js/fairnessEngine.js, so the
# Flask template and static assets can be served as-is by GitHub Pages.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
rm -rf "$OUT"
mkdir -p "$OUT"
cp app/templates/index.html "$OUT/index.html"
cp -r app/static "$OUT/static"
if grep -q "{{\|{%" "$OUT/index.html"; then
  echo "index.html still contains Jinja syntax; it cannot be served statically" >&2
  exit 1
fi
echo "Static site written to $OUT/"
