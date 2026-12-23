#!/bin/sh
# Przebudowa silnika (potrzebna tylko po zmianie okey.c). Wymaga: pip install ziglang
set -e
cd "$(dirname "$0")"
python3 -m ziglang cc -target wasm32-freestanding -mcpu=generic+bulk_memory+simd128 -O3 -ffast-math -fno-builtin -nostdlib \
  -Wl,--no-entry -Wl,-z,stack-size=1048576 -Wl,--max-memory=1073741824 -o ../site/okey.wasm okey.c
ls -l ../site/okey.wasm
