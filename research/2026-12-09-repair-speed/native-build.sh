#!/bin/bash
# Builds the site repair path natively with assertions on and no sanitizer, so it runs at near-normal
# speed: PMP once into libpmp.a (its own asserts live), then one bindings.cpp (Embind block stripped)
# into <work dir>/w-<name>. An assertion that fires means the engine used a vertex, face or array
# slot that does not exist. The harness is ../2026-12-02-stl-round-trip/native/main-full.cpp.
# usage: native-build.sh <work dir> <bindings.cpp> <name> [extra compiler flags, e.g. -DMF_VERIFY]
set -e
W=$(mkdir -p "${1:?work dir}" && cd "$1" && pwd); SRC=$(realpath "${2:?bindings.cpp}"); NAME=${3:?name}; shift 3
HERE=$(cd "$(dirname "$0")" && pwd); R=$(cd "$HERE/../.." && pwd); P=$R/third_party/pmp-library
INC="-I$P/src -I$P/external/eigen-3.4.0 -I$R/third_party/happly"
FL="-std=c++20 -O2 -g1 -D_GLIBCXX_ASSERTIONS"
mkdir -p "$W/obj"; cd "$W"
if [ ! -f libpmp.a ]; then
  for f in $P/src/pmp/surface_mesh.cpp $P/src/pmp/algorithms/*.cpp $P/src/pmp/io/*.cpp; do g++ $FL $INC -c $f -o obj/$(basename $f .cpp).o & done; wait
  ar rcs libpmp.a obj/*.o
fi
bash "$R/research/2026-09-23-repair-batch/native/mkcore.sh" "$SRC" "core-$NAME.inc"
g++ $FL "$@" $INC -I. -DCORE="\"core-$NAME.inc\"" -include unistd.h "$R/research/2026-12-02-stl-round-trip/native/main-full.cpp" libpmp.a -o "w-$NAME"
echo "built $W/w-$NAME"
