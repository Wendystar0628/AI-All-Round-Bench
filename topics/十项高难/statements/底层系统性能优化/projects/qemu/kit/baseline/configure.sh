#!/bin/bash
set -eu
"${1:?pass source directory}/configure" --target-list=riscv64-softmmu --cc=gcc \
  --disable-download --disable-docs --disable-tools --disable-modules \
  --disable-debug-info --disable-plugins --disable-werror --enable-trace-backends=nop \
  --enable-tcg --enable-pixman --enable-fdt=system --enable-lto -Db_lto_threads=8 \
  -Doptimization=3 --extra-cflags=-march=x86-64-v3 --extra-cxxflags=-march=x86-64-v3 \
  --extra-ldflags=-march=x86-64-v3
