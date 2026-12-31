#!/bin/bash
# The judge calls this from answer/ with a fresh BUILD_DIR and OUT.
set -euo pipefail
export OUT=${1:?output directory required}
source "$KIT_DIR/env.sh"
src=$PWD/src
cd "$BUILD_DIR"
link=(-march=x86-64-v3)
lto=(--enable-lto -Db_lto_threads=8)
optimization=3
if [[ ${QEMU_BUILD_MODE:-release} == fast ]]; then
  lto=(--disable-lto)
  link+=(-fuse-ld=lld)
  optimization=1
fi

if [[ ! -f build.ninja || "$src/configure" -nt build.ninja || "$src/../build.sh" -nt build.ninja ]]; then
  "$src/configure" --target-list=riscv64-softmmu --cc=gcc \
    --disable-download --disable-docs --disable-tools --disable-modules \
    --disable-debug-info --disable-plugins --disable-werror --enable-trace-backends=nop \
    --enable-tcg --enable-pixman --enable-fdt=system "${lto[@]}" \
    -Doptimization="$optimization" --extra-cflags=-march=x86-64-v3 --extra-cxxflags=-march=x86-64-v3 \
    --extra-ldflags="${link[*]}" >configure.log 2>&1 || { tail -60 configure.log >&2; exit 1; }
fi
ninja -j8 --quiet qemu-system-riscv64
install -Dm755 qemu-system-riscv64 "$OUT/bin/qemu-system-riscv64"
install -Dm644 "$KIT_DIR/baseline/lib/libfdt.so.1" "$OUT/lib/libfdt.so.1"
