#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .wrangler
STATE_DIR=$(mktemp -d "$PWD/.wrangler/check.XXXXXX")
export STATE_DIR
node -e "require('fs').writeFileSync(process.env.STATE_DIR+'/session.env','SESSION_KEY='+crypto.randomUUID(),{mode:384})"
sh seed.sh > "$STATE_DIR/seed.log"
run() (
 ../node_modules/.bin/wrangler dev --config wrangler.json --local --env-file "$STATE_DIR/session.env" --persist-to "$STATE_DIR" --port 8897 >.wrangler/check.log 2>&1 &
 pid=$!
 trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
 for i in $(seq 1 40); do
   kill -0 "$pid" || break
   if curl -fsS http://127.0.0.1:8897/api/health >/dev/null 2>&1; then
     node check.mjs "$@"
     if [ "$#" = 0 ]; then node auth-check.mjs; fi
     exit 0
   fi
   sleep .5
 done
 cat .wrangler/check.log
 exit 1
)
run --browser
echo 'Restarting local Worker'
run
