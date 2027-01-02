#!/usr/bin/env bash
#
# The map pane's tiles, drawn ahead of time from public/worldmap.jag by the
# client's own MapView (scripts/worldmap/pane-tiles.ts), then, if asked,
# published to GitHub Pages or to the R2 bucket. With none published the pane
# draws its own, in a worker, as it always has.
#
#   npm run map:tiles                  draw into .cache/map-tiles/<version>/
#   npm run map:tiles -- --local       ...and copy them to public/map-tiles/ to
#                                      try with NEXT_PUBLIC_MAP_TILES (printed)
#   npm run map:tiles -- --pages       ...and push them to the GitHub Pages
#                                      repo behind TILE_HOST, then write the
#                                      version into lib/map/tiles.json
#   npm run map:tiles -- --publish     ...or upload them to R2 instead
#
# Run it after `npm run worldmap:update` brings in a new worldmap.jag, and
# commit lib/map/tiles.json. Whichever you publish to, lib/map/tile-host.ts
# must name it.
#
# --pages pushes to PAGES_REPO (default Zanaris-rs/atlas-tiles, served from
# its main branch) as a single commit holding the version now live and the new
# one, so the repository never grows past two versions.
#
# --publish needs rclone and these in the environment (or in .env.r2, which is
# never committed):
#
#   R2_ACCOUNT_ID  R2_ACCESS_KEY_ID  R2_SECRET_ACCESS_KEY  [R2_BUCKET=zanaris-cdn]
#
# A version's tiles never change once uploaded (the version is a hash of the
# map data and the renderer), so a re-run uploads only what is missing and
# meta.json goes last: a version with meta.json is complete.

set -euo pipefail

cd "$(dirname "$0")/.."

MODE="${1:-}"
case "$MODE" in
  "" | --local | --pages | --publish) ;;
  *)
    echo "usage: npm run map:tiles [-- --local | --pages | --publish]" >&2
    exit 2
    ;;
esac

if ! command -v bun > /dev/null; then
  echo "error: bun is required (https://bun.sh)" >&2
  exit 1
fi

# CLIENT_DIR names a Client-TS checkout to use as it is; otherwise the shared
# clone is fetched or refreshed (scripts/lib/client-ts.sh).
if [ -z "${CLIENT_DIR:-}" ]; then
  source scripts/lib/client-ts.sh
  ensure_client_ts
  (cd "$CACHE_DIR" && bun install --frozen-lockfile > /dev/null)
  CLIENT_DIR="$CACHE_DIR"
fi
CLIENT_DIR="$CLIENT_DIR" bun scripts/worldmap/bundle.mjs tiles

OUT=.cache/map-tiles
VERSION="$(bun .cache/worldmap-pane-tiles.js public/worldmap.jag "$OUT" | tee /dev/stderr | sed -n 's/^VERSION=//p')"
if [ -z "$VERSION" ]; then
  echo "error: the renderer did not say which version it drew" >&2
  exit 1
fi
TILES="$OUT/$VERSION"

if [ "$MODE" = --local ]; then
  rm -rf public/map-tiles
  mkdir -p public/map-tiles
  cp -R "$TILES" "public/map-tiles/$VERSION"
  echo
  echo "copied   public/map-tiles/$VERSION (not committed)"
  echo "try it:  NEXT_PUBLIC_MAP_TILES=/map-tiles/$VERSION npm run dev, then open the Map"
  exit 0
fi

if [ -z "$MODE" ]; then
  echo
  echo "drawn    $TILES (pass --pages or --publish to publish, --local to try it here)"
  exit 0
fi

# --- GitHub Pages -------------------------------------------------------

if [ "$MODE" = --pages ]; then
  REPO="${PAGES_REPO:-git@github.com:Zanaris-rs/atlas-tiles.git}"
  SITE=.cache/atlas-pages
  rm -rf "$SITE"
  git clone --quiet --depth 1 "$REPO" "$SITE" 2> /dev/null || git clone --quiet "$REPO" "$SITE"
  LIVE="$(sed -n 's/.*"version": *"\([0-9a-f]*\)".*/\1/p' "$SITE/map/current.json" 2> /dev/null || true)"
  if [ "$LIVE" = "$VERSION" ]; then
    echo "present  map/$VERSION is already live"
  else
    # Keep the version live now, for pages still open on it; drop the rest.
    mkdir -p "$SITE/map"
    find "$SITE/map" -mindepth 1 -maxdepth 1 -type d ! -name "${LIVE:-none}" -exec rm -rf {} +
    cp -R "$TILES" "$SITE/map/$VERSION"
    printf '{ "version": "%s" }\n' "$VERSION" > "$SITE/map/current.json"
    touch "$SITE/.nojekyll"
    echo "push     map/$VERSION -> $REPO"
    (
      cd "$SITE"
      git checkout --quiet --orphan publish
      git add -A
      git commit --quiet -m "Tiles $VERSION"
      git push --quiet --force origin publish:main
    )
  fi
  printf '{ "version": "%s" }\n' "$VERSION" > lib/map/tiles.json
  echo "wrote    lib/map/tiles.json ($VERSION); commit it to point the Map at these tiles"
  exit 0
fi

# --- publish ------------------------------------------------------------

if [ -f .env.r2 ]; then
  set -a
  # shellcheck disable=SC1091
  source .env.r2
  set +a
fi
for name in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY; do
  if [ -z "${!name:-}" ]; then
    echo "error: $name is not set (see the top of scripts/map-tiles.sh)" >&2
    exit 1
  fi
done
if ! command -v rclone > /dev/null; then
  echo "error: rclone is required to publish (https://rclone.org)" >&2
  exit 1
fi
BUCKET="${R2_BUCKET:-zanaris-cdn}"

# An on-the-fly remote from the environment: no rclone config is read or
# written, so none of this machine's own remotes are touched.
r2() {
  RCLONE_S3_PROVIDER=Cloudflare \
    RCLONE_S3_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
    RCLONE_S3_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
    RCLONE_S3_ENDPOINT="${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}" \
    RCLONE_S3_REGION=auto \
    RCLONE_S3_NO_CHECK_BUCKET=true \
    RCLONE_S3_FORCE_PATH_STYLE=true \
    rclone --config "" "$@"
}

IMMUTABLE="Cache-Control: public, max-age=31536000, immutable"
SHORT="Cache-Control: public, max-age=300"

if grep -q meta.json <<< "$(r2 lsf ":s3:$BUCKET/map/$VERSION/meta.json" 2> /dev/null || true)"; then
  echo "present  map/$VERSION is already published"
else
  echo "upload   $TILES -> $BUCKET/map/$VERSION/"
  r2 copy "$TILES" ":s3:$BUCKET/map/$VERSION" --exclude meta.json --size-only \
    --transfers 32 --checkers 32 --header-upload "$IMMUTABLE" --stats 10s --stats-one-line
  r2 copyto "$TILES/meta.json" ":s3:$BUCKET/map/$VERSION/meta.json" --header-upload "$IMMUTABLE"
fi

printf '{ "version": "%s" }\n' "$VERSION" > .cache/map-current.json
r2 copyto .cache/map-current.json ":s3:$BUCKET/map/current.json" --header-upload "$SHORT"
cp .cache/map-current.json lib/map/tiles.json
echo "wrote    lib/map/tiles.json ($VERSION); commit it to point the Map at these tiles"
