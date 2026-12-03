#!/bin/bash
# Rebuilds the mesh sets this study ran on: 220 wild + 300 held-out Thingi10K models from Hugging Face,
# plus the 300 perturbed files derived from them. Resumable; checks everything against research/data/checksums.md5.
# Three ids in sample.txt have no .stl upstream (the study's 217 of 220); they are reported and skipped.
# usage: fetch-meshes.sh [target dir]   (default research/data/thingi10k, git-ignored)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
RES="$HERE/results"
SUMS="$HERE/../../data/checksums.md5"
OUT="${1:-$HERE/../../data/thingi10k}"
BASE=https://huggingface.co/datasets/Thingi10K/Thingi10K/resolve/main
mkdir -p "$OUT/thingi/files" "$OUT/heldout/files" "$OUT/perturbed/files"
OUT="$(cd "$OUT" && pwd)"

get_all() { # <id list file> <target dir>
  xargs -P 8 -I{} sh -c 'f="$0/{}.stl"; [ -s "$f" ] || curl -fsSL --retry 3 -o "$f" "$1/raw_meshes/{}.stl" || { rm -f "$f"; echo "no .stl upstream: {}" >&2; }' "$2" "$BASE" < "$1"
}

curl -fsSL --retry 3 -o "$OUT/thingi/geometry_data.csv" "$BASE/metadata/geometry_data.csv"
curl -fsSL --retry 3 -o "$OUT/thingi/input_summary.csv" "$BASE/metadata/input_summary.csv"
get_all "$RES/sample.txt" "$OUT/thingi/files"
cut -d' ' -f1 "$RES/heldout-sample.tsv" > "$OUT/heldout/ids.txt"
get_all "$OUT/heldout/ids.txt" "$OUT/heldout/files"

# 1% of faces removed, seeds 1-3, as in RESULTS.md "Perturbation"
while read -r id; do
  for s in 1 2 3; do
    f="$OUT/perturbed/files/${id}_s$s.stl"
    [ -s "$f" ] || node "$HERE/perturb.mjs" "$OUT/thingi/files/$id.stl" "$f" 0.01 "$s" > /dev/null
  done
done < "$RES/perturb-ids.txt"

(cd "$OUT" && md5sum --quiet -c "$SUMS")
echo "all meshes verified in $OUT"
