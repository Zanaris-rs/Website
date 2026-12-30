#!/usr/bin/env bash
#
# Draw the scenes at the foot of /play's sidebar in the two Zanaris themes,
# with the game client's own World, ClientBuild and Pix3D:
#
#   public/play/img/moonrise.png  Zanaris: the swamp shed at night, under the moon
#   public/play/img/nexus.png     Nexus: a fairy ring on Zanaris's grass
#
# Both are committed. scripts/scenes/theme-art.ts says how each is drawn.
# Re-run after a content bump that moves the shed or Zanaris, and look at
# both before committing.
#
# Usage:  npm run theme-art:update
#         ENGINE_DIR=/path/to/engine bash scripts/update-theme-art.sh

set -euo pipefail

cd "$(dirname "$0")/.."

source scripts/lib/client-ts.sh
ENGINE_DIR="${ENGINE_DIR:-../Server/engine}"

if ! command -v bun > /dev/null; then
  echo "error: bun is required to run the client's World and ClientBuild (https://bun.sh)" >&2
  exit 1
fi

ensure_client_ts
(cd "$CACHE_DIR" && bun install --frozen-lockfile > /dev/null)

if [ ! -f "$ENGINE_DIR/data/pack/main_file_cache.dat" ]; then
  echo "note     $ENGINE_DIR/data/pack is not built; packing the engine's data"
  npm --prefix "$ENGINE_DIR" run build
fi

CLIENT_DIR="$CACHE_DIR" ENGINE_DIR="$ENGINE_DIR" bun scripts/scenes/theme-art.ts
echo "client   $CLIENT_COMMIT ($CLIENT_BRANCH)"
