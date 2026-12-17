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
HARMONY_VERSION_CODE="$(
  node -e '
    const fs = require("node:fs")
    const source = fs.readFileSync("harmony/AppScope/app.json5", "utf8")
    const match = source.match(/"versionCode"\s*:\s*(\d+)/)
    if (!match) throw new Error("versionCode not found in harmony/AppScope/app.json5")
    process.stdout.write(match[1])
  '
)"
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

  if [[ -n "${RELEASE_TOKEN:-}" ]]; then
    case "$VERSION" in
      *-canary*) CHANNEL="canary" ;;
      *-beta* | *-rc*) CHANNEL="beta" ;;
      *) CHANNEL="stable" ;;
    esac
    HAP_URL="https://github.com/${GITHUB_REPOSITORY:-Youwenqwq/orahako}/releases/download/${TAG}/${ASSET_NAME}"
    SYNC_PAYLOAD="$(
      node -e '
        console.log(JSON.stringify({
          channel: process.argv[1],
          webVersion: process.argv[2],
          hapDownloadUrl: process.argv[3],
          hapChecksum: process.argv[4],
          minHarmonyVersionCode: Number(process.argv[5]),
        }))
      ' "$CHANNEL" "$VERSION" "$HAP_URL" "$CHECKSUM" "$HARMONY_VERSION_CODE"
    )"
    echo "==> Syncing HarmonyOS HAP metadata to /api/version ($CHANNEL)..."
    curl -fsS -X PATCH "${VERSION_API_URL:-https://orahako.welain.com/api/version}" \
      --header "Authorization: Bearer ${RELEASE_TOKEN}" \
      --header "Content-Type: application/json" \
      --data "$SYNC_PAYLOAD"
    echo
  else
    echo "==> /api/version not synced: RELEASE_TOKEN is unset."
  fi
else
  echo "==> Local build ready at $ROOT_DIR/$ASSET_NAME (pass a release tag to upload)."
fi
