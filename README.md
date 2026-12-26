# Krikbuzz Live

**[Watch the live demo](https://krikbuzz-live.krikbuzz-cloud.workers.dev/)** · [Architecture and API](ARCHITECTURE.md) · [Mobile preview](evidence/public-mobile.png) · [Acceptance report](evidence/step-12.md) · [Build decisions and AI use](DECISIONS.md) · [PRD and designs](Krikbuzz-Live-PRD.md)

Follow a simulated Australia vs India cricket match from the first ball to the chase. Each side has five overs. The next game starts automatically, and the delivery sequence keeps increasing across games.

[![Desktop match centre with a live score, predictions and ball-by-ball commentary](evidence/public-desktop.png)](https://krikbuzz-live.krikbuzz-cloud.workers.dev/)

## Test logins

| Access | How to try it |
| --- | --- |
| Live guest | Open the [demo](https://krikbuzz-live.krikbuzz-cloud.workers.dev/) in a private window. No login is needed for scores, rankings, reading chat or Ask. |
| Live fan | Choose **Sign in → New fan? Create account**. Use a unique address such as `judge-<unique-id>@example.invalid`, a display name and a disposable password of 8–256 characters. Replace the placeholder. No email verification is required. Sign out and sign back in with the same details. |
| Local fan | `fan@example.invalid` with the password printed by the optional setup command below. |
| Local admin | `admin@example.invalid` with its own generated password. Use the [admin endpoint](ARCHITECTURE.md#required-api) to advance play. The live owner account is private. |

Each reviewer gets independent picks and rate limits. Public signup always creates a fan. Names, predictions in the rankings and approved chat are visible to other users. Use synthetic information.

## Feature status

| Requirement | Status on the public demo | Quick check |
| --- | --- | --- |
| M1 · Authentication and roles | Live | Sign up and log in. Fan simulation returns 403. |
| M2 · Scoring | Live | Watch the sequence advance. Wides and no-balls add extras without advancing legal balls. |
| M3 · WebSocket and replay | Live | Go offline briefly and reconnect. The client recovers missed deliveries before showing Live. |
| M4 · Predictions and leaderboard | Live | Pick 0–5, 6–10 or 11+ before the over starts. Exact picks earn 10 points, adjacent picks earn 3. |
| M5 · Chat | Live | Signed-in fans can post. Abuse returns 422. A sixth attempt within ten seconds returns 429. |
| M6 · Commentary and Ask | Live with validated cached commentary fallback | Ask “Who is the top scorer?” and then “Who will win?” The second question is refused. |
| M7 · Responsive UI and accessibility | Browser tested | [Keyboard, zoom, offline and layout checks](evidence/step-11.md). Physical phones and manual screen readers remain unverified. |
| Bonus | Offline scorecard and optional voice input | Visit once online before testing offline. Dictation requires browser speech recognition and microphone access. |
| Outside this release | Redis across instances, AI innings highlights and wicket push notifications | A single room coordinates play. The scorecard displays a calculated match summary. |

## Public test results

| Check | Observed result |
| --- | --- |
| 50 WebSocket clients for 10 minutes | 12,050 of 12,050 deliveries in order across five games |
| Commit to client receipt | 173.5 ms p95, 449.5 ms maximum, estimated clock margin 50.5 ms |
| Ten clients disconnected for 30 seconds | All recovered the missed sequences and continued live |
| Independent 24-hour simulator probe | 34,444 consecutive deliveries, longest interval 2.896 s |

The [release report](evidence/step-12.md) includes the failed first run, repeat measurements and raw timing data. The load test used one network. The 24-hour probe ran separately from the public app.

## AI usage log

| Stage | AI assistance | How the output was checked |
| --- | --- | --- |
| 22 Dec · Planning and interface | ChatGPT and Codex helped explore layouts, draft requirements and implement the prototype. The developer selected Design C, the simulator and the no-card constraint. | [Approved screens and scope](Krikbuzz-Live-PRD.md) |
| 23 Dec · Cloud build | Codex helped implement the Worker, D1 migrations, replay and experiments. AI trials exposed invented details in unconstrained commentary. | [Simulator and model experiments](evidence/cloud-feasibility.md) and [ordered replay tests](tests/hub.test.ts) |
| 24 Dec · Integration | AI assistance covered fan features, code, automated tests and debugging. Failed delivery checks led to better instrumentation. Missing commentary led to a validated cache. | [Release report including failures](evidence/step-12.md) |
| 25–26 Dec · Handoff | Codex helped prepare documentation, walkthrough practice, repository checks and local test accounts. | [Build decisions](DECISIONS.md) and [submission checks](evidence/submission-checks.md) |

At runtime Cloudflare Workers AI uses `@cf/ibm-granite/granite-4.0-h-micro` for wording, question classification and moderation. The optional local model is Qwen2.5 0.5B Instruct. [Architecture](ARCHITECTURE.md) explains which responses can be accepted and how the server calculates every statistic.

## Run the Worker locally

Use Node.js 24.22 or newer in the 24.x line, npm and a POSIX shell. From a fresh clone, install dependencies, create a local session key once and seed an empty local D1 database. [`.env.example`](.env.example) lists settings by environment. The Worker reads `cloud/app/.dev.vars` locally. The root example is a reference, not a credentials file.

```sh
npm ci --ignore-scripts
npm --prefix cloud ci
node -e "require('node:fs').writeFileSync('cloud/app/.dev.vars', 'SESSION_KEY=' + require('node:crypto').randomBytes(32).toString('hex'), {flag:'wx', mode:0o600})"
npm --prefix cloud run app:build
npm --prefix cloud run app:seed
# Optional local test logins. Save both generated passwords privately.
node cloud/app/test-logins.mjs
npm --prefix cloud run app:dev
```

The login helper runs against local D1 only. It skips existing addresses and never replaces an existing admin. Run it once before starting Wrangler. The generated logins apply only to that local database. The isolated test suite uses a separate database.

Open [localhost:8897](http://127.0.0.1:8897). For later starts run just the last command. Rebuild after changing the frontend. For later schema changes, stop the preview and follow the [migration instructions](cloud/app/README.md) without reseeding. The local preview uses Wrangler and local D1. For local AI, follow the [model setup](server/README.md#run) before starting the Worker. Without a model, local chat submissions are withheld and AI features are limited.

## Verification and operations

| Command | Scope |
| --- | --- |
| `npm test` | Scoring, simulator, question handling and WebSocket unit tests |
| `npm --prefix cloud run app:test` | Isolated local D1, API, browser and restart checks. Requires Chrome and curl |
| `node cloud/app/settlement-check.mjs` | Prediction boundaries, scoring and voids |

See the [Worker runbook](cloud/app/README.md) for deployment, roles and authorized live testing. The [earlier Fastify prototype](server/README.md) and [feasibility probe](cloud/README.md) are separate from the deployed Worker. Keep keys, owner credentials, local databases and model weights outside Git.

The [37-day capacity test](evidence/storage-capacity.md) covers lossless delivery storage and replay compatibility. The demo runs on Cloudflare Free. Daily compute, storage and inference limits can interrupt service. The simulator supplies all match data. No external cricket feed is required.
