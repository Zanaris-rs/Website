#!/usr/bin/env bash
#
# Redraw the treasure-trail map clues the Clues pages show:
#
#   public/img/clues/maps/<interface>.png
#
# A map clue is an interface built of 3D models, not a stored picture, so
# `scripts/game-icons/clue-maps.ts` draws each one with the revision-289
# client's own renderer, fed from the engine's pack, the way
# `update-game-icons.sh` draws item icons. Committed; re-run after a content
# bump, once the engine has been repacked.
#
# Usage:  npm run clues:maps
#         ENGINE_DIR=/path/to/engine CONTENT_DIR=/path/to/content bash scripts/update-clue-maps.sh

set -euo pipefail

cd "$(dirname "$0")/.."

source scripts/lib/client-ts.sh
ENGINE_DIR="${ENGINE_DIR:-../Server/engine}"
CONTENT_DIR="${CONTENT_DIR:-../Content}"

if ! command -v bun > /dev/null; then
  echo "error: bun is required to run the client's renderer (https://bun.sh)" >&2
  exit 1
fi

ensure_client_ts
(cd "$CACHE_DIR" && bun install --frozen-lockfile > /dev/null)

PACK="$ENGINE_DIR/data/pack"
if [ ! -f "$PACK/main_file_cache.dat" ] || [ ! -f "$PACK/client/interface" ]; then
  echo "note     $PACK is missing; packing the engine's data"
  npm --prefix "$ENGINE_DIR" run build
fi

CLIENT_DIR="$CACHE_DIR" ENGINE_DIR="$ENGINE_DIR" CONTENT_DIR="$CONTENT_DIR" OUT_DIR="." bun scripts/game-icons/clue-maps.ts
echo "  client:      $CLIENT_COMMIT ($CLIENT_BRANCH)"
