#!/usr/bin/env bash
set -euo pipefail

# Build an unsigned HarmonyOS NEXT HAP locally and optionally upload it to an existing GitHub Release.
# Usage:
#   scripts/release-harmony.sh              # Build and stage app-harmony-<version>-unsigned.hap locally
#   scripts/release-harmony.sh v0.16.0      # Build, stage, and upload to GitHub Release v0.16.0

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

TAG="${1:-}"
VERSION="$(node -p "require('./package.json').version")"
ASSET_NAME="app-harmony-${VERSION}-unsigned.hap"
HAP_PATH="harmony/entry/build/default/outputs/default/entry-default-unsigned.hap"

echo "==> Building Web static export (v${VERSION})..."
pnpm run build

echo "==> Syncing HarmonyOS host bridge and web assets..."
pnpm run sync:harmony

echo "==> Assembling HarmonyOS HAP..."
(cd harmony && hvigorw assembleHap --no-daemon)

if [[ ! -f "$HAP_PATH" ]]; then
  echo "Error: unsigned HAP not found at $HAP_PATH" >&2
  exit 1
fi

cp "$HAP_PATH" "$ASSET_NAME"
echo "==> Inspecting HarmonyOS package..."
pnpm run inspect:package -- "$ASSET_NAME" --dist dist
CHECKSUM="$(sha256sum "$ASSET_NAME" | cut -d' ' -f1)"
echo "==> Staged $ASSET_NAME"
echo "    SHA-256: $CHECKSUM"

if [[ -n "$TAG" ]]; then
  echo "==> Uploading $ASSET_NAME to GitHub Release $TAG..."
  gh release upload "$TAG" "$ASSET_NAME" --clobber
  rm -f "$ASSET_NAME"
  echo "==> Uploaded $ASSET_NAME to $TAG"
else
  echo "==> Local build ready at $ROOT_DIR/$ASSET_NAME (pass a release tag to upload)."
fi
