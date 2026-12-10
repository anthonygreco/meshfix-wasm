#!/bin/bash
# usage: nsweep.sh <harness> <file>  -> one line: OK | ABORT <assert> | TIMEOUT | RC<n>
out=$(timeout 300 "$1" "$2" 2>&1); rc=$?
if echo "$out" | grep -q "Assertion\|assertion"; then echo "ABORT $2 $(echo "$out" | grep -m1 -o "[a-z_]*\.h:[0-9]*\|Assertion '[^']*'" | head -2 | tr '\n' ' ')";
elif [ $rc -eq 124 ]; then echo "TIMEOUT $2"; elif [ $rc -ne 0 ]; then echo "RC$rc $2"; else echo "OK $2"; fi
