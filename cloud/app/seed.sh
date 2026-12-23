#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .wrangler
node fixture.mjs > .wrangler/fixture.sql
../node_modules/.bin/wrangler d1 migrations apply krikbuzz-live --config wrangler.json --local --persist-to "${STATE_DIR:-.wrangler/state}"
../node_modules/.bin/wrangler d1 execute krikbuzz-live --config wrangler.json --local --persist-to "${STATE_DIR:-.wrangler/state}" --file .wrangler/fixture.sql
