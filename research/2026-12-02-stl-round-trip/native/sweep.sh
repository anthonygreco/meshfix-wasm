#!/bin/bash
# One line per file: OK, SAN (sanitizer report), TIMEOUT or RC<code>.
# usage: xargs -d '\n' -P 6 -n 1 sweep.sh < list-of-absolute-paths   (H=<work dir>/h-full)
f="$1"; out=$(timeout 900 "${H:?set H to the h-full binary}" "$f" 2>&1); rc=$?
if echo "$out" | grep -q "ERROR: AddressSanitizer\|runtime error"; then echo "SAN $f $(echo "$out" | grep -m1 'ERROR: AddressSanitizer\|runtime error' | cut -c1-200)";
elif [ $rc -eq 124 ]; then echo "TIMEOUT $f"; elif [ $rc -ne 0 ]; then echo "RC$rc $f"; else echo "OK $f"; fi
