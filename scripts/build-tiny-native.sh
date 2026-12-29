#!/bin/bash
# Optional acceleration for Linux BB servers with Rust, curl and gzip.
set -eu
dest=${1:?Pass the plugin data directory ending in plugins/kenzo-voice/tinyasr}
rev=8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Skip the upstream model collection (>1 GB). Only the dependency-free crate is needed.
mkdir -p "$work/src/lid"
for file in Cargo.toml src/{compat,context,fbank,ffi,file,kernels,lib,model,no_std_runtime,onnx,par,pool,session,text,tinypar,vad,zapformer}.rs src/lid/{ffi,gemm,mod}.rs; do
  curl -fsSL --retry 2 "https://raw.githubusercontent.com/dkaraush/tinyasr/$rev/$file" -o "$work/$file"
done
cp "$(dirname "$0")/tiny-native.rs" "$work/src/main.rs"
RUSTFLAGS="-C target-cpu=native" cargo build --release --offline --manifest-path "$work/Cargo.toml" --bin tinyasr
mkdir -p "$dest"
install -m 755 "$work/target/release/tinyasr" "$dest/.tinyasr-new"
mv "$dest/.tinyasr-new" "$dest/tinyasr-8bdecc4d-v2"
