# Krikbuzz Live

[Approved plan](Krikbuzz-Live-PRD.md) · [Local app](http://127.0.0.1:3000)

The current implementation runs on one machine. No subscriptions, external AI keys, payment methods or remote database are needed. The host must remain awake. A local URL cannot be submitted as the competition link.

## Run

Use Node 24.22 or later in the Node 24 line and npm. Install with `npm ci --ignore-scripts`. This project uses a prebuilt node-llama-cpp binary. The tested machine is an Apple Silicon Mac with Metal. Other platforms require their own compatible prebuilt binary.

Download [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/main/qwen2.5-0.5b-instruct-q4_k_m.gguf) into `.tools/model.gguf` or set MODEL_PATH to its path. This workspace already has the model. The weights are excluded from Git. Without them the scoreboard and statistical queries still work, but chat moderation returns 503 and commentary uses its initial fallback.

Run `npm run build` then `npm start`. Wait for “Local AI ready”. Environment variables are documented in .env.example. With no JWT_SECRET sessions expire on process restart. Tokens live only in browser memory and expire after eight hours. Use a fresh login after reload. To provision a registered admin, stop the server and run `node server/admin.ts user@example.test` using the same DB_PATH. Restart and sign in again.

On this Mac npm is installed locally inside .tools. When using the bundled runtime in a new shell from this project folder, run

```sh
export PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"
node .tools/bin/npm-cli.js run build
node server/index.ts
```

## Storage and operations

PGlite embeds PostgreSQL in the server process. Use exactly one process per data directory. The schema is scoped to one demo match. Stop the process before copying data/ for backup or restoring a known-good snapshot. Keep the matching Git revision and package lock. Never publish the database, model weights or .tools. Static serving is restricted to dist/. Verify /api/health, increasing lastSeq, a fresh chat classification and replay after a restart.

## Tests

- `npm test` runs scoring and grounding units. `node tests/restart.ts` starts an isolated temporary database on port 3186 to verify durable auth, admin, concurrent predictions and settlement.
- For full QA start a **separate** instance with `PORT=3099 DB_PATH=.tools/test-db node server/index.ts`. Wait for model readiness. Run `node tests/contract.ts` and `npm run load` against 3099. The contract creates synthetic fans. Load defaults to 50 connections for 600 seconds. Set URL_BASE explicitly for another authorized target. Run from the same machine or synchronize clocks for one-way measurements.
- With Chrome installed, `node tests/browser.ts` uses localhost:3000 for responsive and offline checks. `node tests/fan.ts` uses 3099 and writes synthetic data. Run during the middle of an over to avoid an actual prediction cutoff.

## Walkthrough

1. Follow a ball from server/score.ts to the transaction in server/index.ts. Each match row lock covers the ball insert, score snapshot, AI job and points. The simulator emits every 2.5 seconds. All wickets are bowled, wides and no-balls award one extra each. The game loops after a chase, tie or completed defence.
2. The socket buffers broadcasts before reading the high-water sequence. Pages of historical deliveries precede newer buffered events. The browser persists a contiguous cursor alongside its public snapshot. A gap triggers reconnect. Chat and ranks refresh separately. Scroll down to pin the score and pause the reading position.
3. The prediction target is returned by GET /api/matches. The first delivery locks its over, including an illegal one. A composite key and the match lock prevent double credit. Ranking points persist across games.
4. The local LLM decodes within a grammar. Every delivery gets an immediate provisional line and a durable job. The model selects between two grounded phrasings for that outcome. This limits variety. Ask checks supported intents, uses a model classification and derives every number from current-game records. Moderation combines rules and a small local classifier. It can misclassify messages. No Gemini calls occur. Voice dictation is optional browser functionality and may use the browser vendor's service.
5. At larger scale, measure socket buffers, outbound bandwidth and replay load. Move the embedded store to shared PostgreSQL, elect one writer and use Redis fan-out plus persistent replay. Fan out one encoded event per delivery. The present design has no multi-instance support.

## Release limits

Pending external hosting approval, public TLS and public-link acceptance. No guarantee of continuous uptime on a laptop. No wicket push, Redis or AI innings highlights. Monitor disk use as match history grows. Before internet exposure review request limits, model queue capacity and backup rotation. The PWA caches the shell and public match snapshot. It does not cache authentication or private prediction history.
