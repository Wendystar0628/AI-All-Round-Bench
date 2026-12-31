#!/bin/bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
tmp="$(mktemp -d .build.XXXXXXXX)"
trap 'rm -f -- "$tmp/driver.o" "$tmp/libarray_driver.a" "$tmp/reference.so" "$tmp/public_exec"; rmdir -- "$tmp"' EXIT
cc -std=c11 -O2 -Wall -Wextra -Werror -pthread -fPIC -c driver.c -o "$tmp/driver.o"
ar rcsD "$tmp/libarray_driver.a" "$tmp/driver.o"
cc -std=c11 -O3 -Wall -Wextra -Werror -shared -fPIC reference.c -o "$tmp/reference.so"
cc -std=c11 -O2 -Wall -Wextra -Werror public_exec.c -o "$tmp/public_exec"
mv -f -- "$tmp/libarray_driver.a" "$tmp/reference.so" "$tmp/public_exec" .
