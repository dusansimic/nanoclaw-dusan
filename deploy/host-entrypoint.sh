#!/bin/sh
# Entrypoint of the NanoClaw host image.
#   no arguments : prepare state, then run the host (node dist/index.js)
#   with arguments: prepare state, then run them (setup steps, ncl, shell)
set -eu

cd /app

for d in data groups logs store templates config; do
  mkdir -p "$d"
done
touch config/.env

: "${CONTAINER_IMAGE:?CONTAINER_IMAGE is not set}"
if ! docker image inspect "$CONTAINER_IMAGE" >/dev/null 2>&1; then
  echo "[entrypoint] pulling agent image $CONTAINER_IMAGE"
  docker pull "$CONTAINER_IMAGE"
fi

# The upgrade tripwire needs a marker that matches this code. The image is the
# sanctioned upgrade path, so stamp it when the version differs or is missing.
code_version=$(node -p "require('./package.json').version")
marker_version=""
if [ -f data/upgrade-state.json ]; then
  marker_version=$(node -p "try{require('./data/upgrade-state.json').version||''}catch(e){''}" 2>/dev/null || true)
fi
if [ "$marker_version" != "$code_version" ]; then
  echo "[entrypoint] stamping upgrade marker $code_version (via image)"
  pnpm exec tsx scripts/upgrade-state.ts set "$code_version" image
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi
exec node dist/index.js
