#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .wrangler
STATE_DIR=$(mktemp -d "$PWD/.wrangler/check.XXXXXX")
export STATE_DIR
node -e "require('fs').writeFileSync(process.env.STATE_DIR+'/session.env','SESSION_KEY='+crypto.randomUUID(),{mode:384})"
if [ "${RANKS:-false}" = true ]; then
 ../node_modules/.bin/wrangler d1 migrations apply krikbuzz-live --config wrangler.json --local --persist-to "$STATE_DIR" > "$STATE_DIR/seed.log"
 ../node_modules/.bin/wrangler d1 execute krikbuzz-live --config wrangler.json --local --persist-to "$STATE_DIR" --command "INSERT INTO users VALUES(1,'owner@example.invalid','Owner','disabled',0,'admin')" > "$STATE_DIR/admin.log"
else
 sh seed.sh > "$STATE_DIR/seed.log"
fi
if [ "${CHAT:-false}" = true ] || [ "${COMMENTARY:-false}" = true ] || [ "${ASK:-false}" = true ]; then
 if [ "${ASK:-false}" != true ]; then FIXTURE=false; fi
 printf '\nLOCAL_MODERATOR=true\n' >> "$STATE_DIR/session.env"
 model_script=local-moderator.mjs
 if [ "${FAULTS:-false}" = true ]; then model_script=failed-model.mjs; fi
 MODEL_PATH="$PWD/../../.tools/model.gguf" node "$model_script" > "$STATE_DIR/model.log" 2>&1 &
 mod=$!
 trap 'kill "$mod" 2>/dev/null || true' EXIT
 for i in $(seq 1 50);do
   if grep -q 'Local moderator ready' "$STATE_DIR/model.log"; then break;fi
   sleep .3
 done
 grep -q 'Local moderator ready' "$STATE_DIR/model.log" || { tail -8 "$STATE_DIR/model.log";exit 1; }
fi
run() (
 ../node_modules/.bin/wrangler dev --config wrangler.json --local --var FIXTURE:"${FIXTURE:-true}" --env-file "$STATE_DIR/session.env" --persist-to "$STATE_DIR" --port 8897 >.wrangler/check.log 2>&1 &
 pid=$!
 trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
 for i in $(seq 1 40); do
   kill -0 "$pid" || break
   if curl -fsS http://127.0.0.1:8897/api/health >/dev/null 2>&1; then
     if [ "${COMMENTARY:-false}" = true ]; then node --experimental-transform-types commentary-check.mjs; exit 0; fi
     if [ "${USABILITY:-false}" = true ]; then node usability.mjs; node ui-check.mjs; exit 0; fi
     if [ "${ASK:-false}" = true ]; then node ask-check.mjs; exit 0; fi
     if [ "${CHAT:-false}" = true ]; then node chat-check.mjs; exit 0; fi
     if [ "${RANKS:-false}" = true ]; then node rank-check.mjs; exit 0; fi
     if [ "${REALTIME:-false}" = true ]; then
       node realtime-check.mjs "$@"
       exit 0
     fi
     if [ "${FIXTURE:-true}" = false ]; then
       node live-check.mjs "$@"
       if [ "$#" != 0 ]; then node browser-replay.mjs; fi
       exit 0
     fi
     node check.mjs "$@"
     if [ "$#" != 0 ]; then node ui-check.mjs; fi
     if [ "$#" = 0 ]; then node auth-check.mjs; fi
     exit 0
   fi
   sleep .5
 done
 cat .wrangler/check.log
 exit 1
)
if [ "${REALTIME:-false}" = true ]; then
  FIXTURE=false
  run
  run --restart
  exit 0
fi
if [ "${USABILITY:-false}" = true ] || [ "${ASK:-false}" = true ] || [ "${COMMENTARY:-false}" = true ] || [ "${CHAT:-false}" = true ] || [ "${RANKS:-false}" = true ]; then run; exit 0; fi
run --browser
echo 'Restarting local Worker'
run

../node_modules/.bin/wrangler d1 execute krikbuzz-live --config wrangler.json --local --persist-to "$STATE_DIR" --command "INSERT INTO users VALUES (900,'synthetic@example.invalid','Simulator','disabled',0,'admin')" > "$STATE_DIR/owner.log"
FIXTURE=false
run
run --restart

../node_modules/.bin/wrangler d1 execute krikbuzz-live --config wrangler.json --local --persist-to "$STATE_DIR" --json --command "SELECT outcome,final_seq,(SELECT count(*) FROM balls WHERE seq>50 AND (retry_ms IS NULL OR commentary IS NOT NULL)) AS missing FROM games WHERE game=1" > "$STATE_DIR/audit.json"
node -e "const [row]=require(process.env.STATE_DIR+'/audit.json')[0].results;require('node:assert/strict')(row.final_seq>50 && row.outcome && row.missing===0);console.log('Result and pending commentary verified',row)"
