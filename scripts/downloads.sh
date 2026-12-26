#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p site/downloads
out="$PWD/site/downloads"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bloop-source"
cp -R package.json bun.lock tsconfig.json index.ts src scripts tests examples "$tmp/bloop-source/"
(cd "$tmp" && zip -qr "$out/source.tmp.zip" bloop-source)
mv "$out/source.tmp.zip" "$out/bloop-source.zip"
if [ "$(uname -sm)" = "Darwin arm64" ]; then
  bun run build
  mkdir "$tmp/bloop-mac"
  cp dist/bloop dist/SHA256SUMS "$tmp/bloop-mac/"
  (cd "$tmp" && zip -qr "$out/mac.tmp.zip" bloop-mac)
  mv "$out/mac.tmp.zip" "$out/bloop-mac.zip"
fi
