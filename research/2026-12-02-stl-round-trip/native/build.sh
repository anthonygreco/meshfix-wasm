#!/bin/bash
# Builds the repair path natively with ASan/UBSan: PMP once into libpmp-asan.a, then
# cpp/bindings.cpp (Embind block stripped) into h-full. usage: build.sh <work dir>
set -e
W=${1:?work dir}; R=$(cd "$(dirname "$0")/../../.." && pwd); P=$R/third_party/pmp-library
INC="-I$P/src -I$P/external/eigen-3.4.0 -I$R/third_party/happly"
FL="-std=c++20 -fsanitize=address,undefined -fno-omit-frame-pointer -O1 -g"
mkdir -p "$W/obj"; cd "$W"
if [ ! -f libpmp-asan.a ]; then
  for f in $P/src/pmp/surface_mesh.cpp $P/src/pmp/algorithms/*.cpp $P/src/pmp/io/*.cpp; do g++ $FL $INC -c $f -o obj/$(basename $f .cpp).o & done; wait
  ar rcs libpmp-asan.a obj/*.o
fi
bash $R/research/2026-09-23-repair-batch/native/mkcore.sh $R/cpp/bindings.cpp core.inc
g++ $FL $INC -I. -DCORE='"core.inc"' -include unistd.h "$(dirname "$0")/main-full.cpp" libpmp-asan.a -o h-full
