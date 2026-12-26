# Step 02 • local foundation

Use Node 24, npm, a POSIX shell, curl and Chrome. From the repository root install the locked dependencies with `npm ci --ignore-scripts` and `npm --prefix cloud ci`. Automated tests generate a temporary signing key. No Cloudflare login or AI binding is needed.

- Run `npm --prefix cloud run app:test` with port 8897 free. It builds the React client, checks Worker types, migrates a fresh local D1 database, seeds 50 synthetic balls, checks the browser and restarts Wrangler against that same database. Test state and logs stay under the ignored cloud/app/.wrangler directory.
- For a persistent preview run `npm --prefix cloud run app:build`, then `npm --prefix cloud run app:seed` once on an empty local database. Start `npm --prefix cloud run app:dev` and open [localhost](http://127.0.0.1:8897). Stop with Ctrl+C. For later schema changes run `../node_modules/.bin/wrangler d1 migrations apply krikbuzz-live --local` from cloud/app without reseeding.
- The Worker serves dist, the health route, match list, snapshot, history and socket on one origin. MATCH identifies one MatchRoom per demo. DB holds D1 records. Rebuilding from the final ball restores the cursor and score. Tests set FIXTURE=true to freeze the score during authentication and browser checks. The default app clock runs after the first match request.
- The database ID is a local placeholder. Keep this configuration separate from cloud/wrangler.json and its separate feasibility probe. No remote migration or app deployment is part of this local test. Run `npm --prefix cloud run probe:check` only to read the public probe and replay one ball.

## Step 03 • identity

For local sign-in create cloud/app/.dev.vars with SESSION_KEY set to 32 random bytes encoded as hex. This file is ignored. For deployment use a separate Worker secret. Missing configuration disables signup and login. Never use a VITE_ variable for this key.

The AUTH Durable Object handles Argon2id. D1 stores the salt and digest in PHC format. The client keeps the signed one-hour bearer token in memory and clears it on logout or expiry. Logout clears this browser session. A token remains valid until expiry, and the server rechecks the current role on every protected request.

Before public launch register the owner privately, confirm the numeric ID and email directly in D1, and verify that no admin exists. From a restricted database session update only that ID and email to admin. Verify one affected row and exactly one admin. The unique index prevents a second admin. To revoke privileges set that same account back to fan. There is no public role assignment endpoint.

Run `npm --prefix cloud run app:test` for the isolated browser and API suite. Only synthetic users are promoted in tests. The simulator endpoint accepts a signed admin request and commits one delivery through MatchRoom.advance. Scheduled and manual deliveries share the same commit path.

## Step 04 • automatic scoring

Apply pending local migrations before starting an existing database. For a fresh match omit the fixture seed and run the migration command above. Opening the match wakes its Durable Object. The normal timer targets 2,500 ms after the previous ball. A storage alarm is scheduled 200 ms later for recovery. If a process restarts late, one delivery is due immediately. The writer never backdates events.

The latest D1 row stores the score, current over total and next deadline. A pending commentary row has null commentary and a retry timestamp. No model calls run in the scoring path. The same D1 batch settles completed overs and voids incomplete predictions. The target innings may start in the future so predictions reference the match and the coordinator validates the innings and over.

From the root run `npm test` for scoring invariants and `npm --prefix cloud run app:test` for the browser, API, D1 and clock checks. Allow about two minutes. The clock check runs without connected viewers and includes a game change. The 24-hour public feasibility probe is separate.

## Step 05 • ordered replay

The browser caches the score and sequence together. It reconnects with the last applied sequence, ignores duplicates and stops at a gap. A 15-second ping checks the socket. After 30 seconds of silence the client retries with jitter and exponential backoff from 0.5 to 8 seconds.

Each socket joins the hub before its replay ceiling is captured. History is read in pages of 128, increasing to 2,048 when more than 4,096 deliveries are missing. During replay, up to 64 overlapping broadcasts are buffered. The hub drains them and marks the socket live in one synchronous operation. A send queue above 256 KiB or a gap triggers reconnect. A surviving socket carries its last sent sequence in a Durable Object attachment. On restoration, the hub uses that cursor to replay committed rows. A fresh connection always uses the client's own cursor.

After ready, the client reads /api/matches/demo/updates separately for stored messages, rankings and commentary. Those features still need their live producers in later steps.

Run `npm test` and `npm --prefix cloud run app:test` from the root. Then run `REALTIME=true sh cloud/app/test.sh` with port 8897 free. The isolated local run checks 50 viewers, a 30-second outage for ten, a game boundary, an empty backlog, HTTP parity and restart. Latencies use the ball timestamp and the same host clock. Public acceptance is a separate Step 12 run.

## Step 08 • fan chat

Run `npm --prefix cloud run app:dev` after building and applying migrations. With the workspace GGUF model present the local moderator listens only on 127.0.0.1:8898. The default app configuration makes no remote AI calls. For the later public deployment bind Workers AI as AI, omit LOCAL_MODERATOR and validate the free quota before enabling chat. No moderator, an invalid reply or a five-second timeout produces HTTP 503 and withholds the message.

Run `CHAT=true sh cloud/app/test.sh` after building. It uses the existing local model, temporary D1 data, synthetic accounts and headless Chrome. The rolling limit counts valid submissions before moderation. Rejected text never enters the chat table. Only approved, committed messages reach sockets.

## Step 09 • commentary

The local model service also handles commentary. After the ball commits and broadcasts, an independent task reads up to two pending rows. The model selects wording from alternatives built only from each delivery. Only exact ID and text matches are stored. The feed shows Ball data until the AI line arrives. Three failed attempts leave the factual fallback visible. These are gaps in AI coverage.

With the local GGUF model and a completed build, run `COMMENTARY=true sh cloud/app/test.sh`, then `FAULTS=true COMMENTARY=true sh cloud/app/test.sh`. Avoid rebuilding during either run. The fault test substitutes a local server. See Step 12 below for the deployed commentary path.

## Step 12 • public release

The live app uses krikbuzz-live for both Worker and D1. The independent 24-hour experiment uses krikbuzz-probe. Keep their bindings separate. The single demo stream uses seq as its SQLite integer primary key. Current and previous game reads start at the previous final sequence.

Build with `npm --prefix cloud run app:build` from the repository root. In cloud/app set D1_DATABASE_ID for the app database and run `node deployment-config.mjs` to create the ignored remote configuration. Use the project Wrangler binary with `-c wrangler.remote.json` for remote migration and deployment. Keep SESSION_KEY in the Worker secret store. Existing deployments preserve the binding. Never upload the owner file or run seed scripts against production.

Set URL_BASE to the public HTTPS origin. From cloud/app run `node acceptance.mjs` only with authorization. It uses the private owner credentials from the ignored workspace, creates a synthetic fan, posts one message and prediction and manually advances play. Run `node load-public.mjs` separately to avoid manual interventions. Allow about eleven minutes. Timing traces in .tools/receipts12.json contain client index, sequence, delivery timestamp, post-commit timestamp and receipt timestamp in milliseconds.

The public Worker requests one constrained selection per fresh delivery. If the response fails validation or takes more than 1.7 seconds, or the delivery is over five seconds old, it checks a cached local-model selection against that delivery’s two valid alternatives. Both paths use the same line field. Coverage counts do not distinguish live inference from cache hits. Local generation still uses batches.

Run `node --experimental-transform-types audit-public.mjs 500` to verify scores, sequence and commentary through delivery 500. Use this full-history audit only on small acceptance datasets. With MODEL_PATH set to the local GGUF, `node --experimental-transform-types prepare-lines.mjs` regenerates line-cache.ts for the roster. Run from cloud/app. The one-time recovery utility backfill.mjs takes an upper sequence number and generates SQL locally for manual review. Its guarded updates apply only to exhausted rows with no commentary.

For a separate rate-limit and settlement check, run `node limits-public.mjs` with the same deployment authorization. This creates a synthetic fan, sends moderation test inputs and enters one prediction. A chase ending before the target over results in a void and requires a new test.

## Storage and rollback

Run `node --experimental-transform-types cloud/app/storage-check.mjs --full` from the root with Node 24. It uses an in-memory SQLite database and the real migrations. The full run simulates 37 days of new deliveries. It makes no cloud calls. See [measurements and assumptions](../../evidence/storage-capacity.md).

Compact v1 writes are the default. The deployed D1 tables and URL are unchanged. There is no migration, deletion or expiration policy. Keep both read formats in every future release. To temporarily resume full writes, deploy this compatible code with `--var LEGACY_WRITES:true`. Re-enable compact writes with `--var LEGACY_WRITES:false` after verification. A legacy-only build cannot recover a compact last row. The flag is for short emergencies because full records consume more storage.

Check with `../node_modules/.bin/wrangler d1 info krikbuzz-live -c wrangler.remote.json --json` from cloud/app. Watch database_size, rows_read_24h and rows_written_24h. Check the latest two sequence numbers a few seconds apart and request replay from an earlier sequence. Before further changes save a D1 Time Travel bookmark and keep a protected backup. Roll code back to a dual-format reader first. Restoring older data over live D1 can discard newer deliveries.
