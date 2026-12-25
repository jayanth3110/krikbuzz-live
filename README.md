# Krikbuzz Live

**[Watch the live demo](https://krikbuzz-live.krikbuzz-cloud.workers.dev/)** · [Mobile preview](evidence/public-mobile.png) · [Acceptance report](evidence/step-12.md) · [Build decisions and AI use](DECISIONS.md) · [PRD and designs](Krikbuzz-Live-PRD.md)

Follow a simulated Australia vs India cricket match from the first ball to the chase. Each side has five overs. The next game starts automatically, and the delivery sequence keeps increasing across games.

[![Desktop match centre with a live score, predictions and ball-by-ball commentary](evidence/public-desktop.png)](https://krikbuzz-live.krikbuzz-cloud.workers.dev/)

## Try it

- **Watch as a guest.** Follow the scorecard and commentary. Ask Krik AI “Who is the top scorer?” or “What is the run rate?”
- **Sign up as a fan.** Pick 0–5, 6–10 or 11+ runs before the next over starts. An exact pick earns 10 points and an adjacent bucket earns 3. Watch the rankings update or join moderated chat.
- **Test a reconnect.** Go offline for a few deliveries, then reconnect. The client resumes from its last applied sequence and catches up before showing live play.

## Public test results

| Check | Observed result |
| --- | --- |
| 50 WebSocket clients for 10 minutes | 12,050 of 12,050 deliveries in order across five games |
| Commit to client receipt | 173.5 ms p95, 449.5 ms maximum, estimated clock margin 50.5 ms |
| Ten clients disconnected for 30 seconds | All recovered the missed sequences and continued live |
| Independent 24-hour simulator probe | 34,444 consecutive deliveries, longest interval 2.896 s |

The [release report](evidence/step-12.md) includes the failed first run, repeat measurements and raw timing data. The load test used one network. The 24-hour probe ran separately from the public app.

## How a ball reaches the screen

1. A [Durable Object](cloud/app/index.ts) schedules a delivery every 2.5 seconds with an alarm for recovery. The [scoring engine](server/score.ts) counts wides and no-balls as extras without advancing the legal ball count.
2. The match coordinator commits the ball and any over settlement to D1. The [WebSocket hub](cloud/app/hub.ts) broadcasts it immediately. During replay, each socket queues newer events until its stored history has arrived.
3. [Commentary](cloud/app/commentary.ts) runs after broadcast. Workers AI chooses from factual alternatives derived from the delivery. Slow or invalid responses use a validated, precomputed local-model choice.
4. [Krik AI](cloud/app/ask.ts) checks supported questions and computes statistics from records through a fixed sequence. [Answer templates](server/questions.ts) supply the wording. Unsupported questions receive a refusal.

The [React client](src/main.tsx) and TypeScript Worker share one origin. Guests can read the match. The server checks signed sessions and roles for protected operations. A public signup always creates a fan. Only the owner can manually advance play.

## Run the Worker locally

Use Node.js 24.22 or newer in the 24.x line, npm and a POSIX shell. From a fresh clone, install dependencies, create a local session key once and seed an empty local D1 database.

```sh
npm ci --ignore-scripts
npm --prefix cloud ci
node -e "require('node:fs').writeFileSync('cloud/app/.dev.vars', 'SESSION_KEY=' + require('node:crypto').randomBytes(32).toString('hex'), {flag:'wx', mode:0o600})"
npm --prefix cloud run app:build
npm --prefix cloud run app:seed
npm --prefix cloud run app:dev
```

Open [localhost:8897](http://127.0.0.1:8897). For later starts run just the last command. Rebuild after changing the frontend. The local preview uses Wrangler and local D1. For local AI, follow the [model setup](server/README.md#run) before starting the Worker. Without a model, local chat submissions are withheld and AI features are limited.

## Verification and operations

| Command | Scope |
| --- | --- |
| `npm test` | Scoring, simulator, question handling and WebSocket unit tests |
| `npm --prefix cloud run app:test` | Isolated local D1, API, browser and restart checks. Requires Chrome and curl |
| `node cloud/app/settlement-check.mjs` | Prediction boundaries, scoring and voids |

See the [Worker runbook](cloud/app/README.md) for deployment, roles and authorized live testing. The [earlier Fastify prototype](server/README.md) and [feasibility probe](cloud/README.md) are separate from the deployed Worker. Keep keys, owner credentials, local databases and model weights outside Git.

The demo runs on Cloudflare Free. Daily compute, storage and inference limits can interrupt service. The simulator supplies all match data. No external cricket feed is required.
