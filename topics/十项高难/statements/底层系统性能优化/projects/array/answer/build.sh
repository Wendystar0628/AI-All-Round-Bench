#!/bin/bash
set -euo pipefail
out=${1:?usage: bash build.sh OUT}
mkdir -p "${BUILD_DIR:?}"
cmake -S src -B "${BUILD_DIR:?}" -G Ninja \
    -DCMAKE_BUILD_TYPE=Release -DSDK="${KIT_DIR:?}/sdk" >"$BUILD_DIR/configure.log" 2>&1 || {
    cat "$BUILD_DIR/configure.log" >&2
    exit 1
}
cmake --build "$BUILD_DIR" --target array --parallel 8
install -Dm755 "$BUILD_DIR/array" "$out/bin/array"
