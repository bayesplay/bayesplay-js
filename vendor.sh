#!/bin/bash

set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source_dir=${BAYESPLAY_WASM_DIR:-}
vendor_dir="$script_dir/vendor/bayesplay-wasm"

if [[ -z "$source_dir" ]]; then
  checkout_dir=$(mktemp -d)
  trap 'rm -rf -- "$checkout_dir"' EXIT
  git clone --depth 1 --branch build --single-branch \
    https://github.com/bayesplay/bayesplay-wasm.git "$checkout_dir"
  source_dir="$checkout_dir"
fi

if [[ ! -d "$source_dir/dist" || ! -f "$source_dir/package.json" ]]; then
  echo "error: source must contain dist/ and package.json: $source_dir" >&2
  exit 1
fi

source_dir=$(realpath -- "$source_dir")
if [[ -d "$vendor_dir" ]]; then
  vendor_dir=$(realpath -- "$vendor_dir")
  if [[ "$source_dir" == "$vendor_dir" || "$source_dir" == "$vendor_dir/"* ]]; then
    echo "error: BAYESPLAY_WASM_DIR cannot point inside the vendor destination: $vendor_dir" >&2
    exit 1
  fi
fi

rm -rf -- "$vendor_dir"
mkdir -p -- "$vendor_dir"
cp -R -- "$source_dir/dist" "$vendor_dir/"
cp -- "$source_dir/package.json" "$vendor_dir/"
bun install --cwd "$script_dir"
