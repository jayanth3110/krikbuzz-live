#!/bin/sh
set -eu
cd "$(dirname "$0")"
export MODEL_PATH="${MODEL_PATH:-$PWD/../../.tools/model.gguf}"
if [ -f "$MODEL_PATH" ]; then
  node local-moderator.mjs &
  model=$!
  trap 'kill "$model" 2>/dev/null || true' EXIT
  set -- --var LOCAL_MODERATOR:true
else
  echo 'Local model unavailable. Chat submissions will be withheld.'
fi
../node_modules/.bin/wrangler dev --config wrangler.json --local --port 8897 "$@"
