# Day 1 · Cloudflare feasibility

This directory isolates the Workers experiment from the earlier local app. It shares the scoring engine. The D1 ID is a local placeholder. No production resources are configured.

From cloud/ install locked dependencies, then run the local Wrangler binary with `d1 migrations apply krikbuzz-probe --local` and `dev --local --port 8811`. A request to /api/matches starts the match. Inspect /probe for the cursor and active connections. From the repository root run tests/load.ts and tests/replay.ts with Node 24 and URL_BASE=http://127.0.0.1:8811. Restart Wrangler to verify that seq continues from D1.

This probe stores one snapshot per ball and schedules an alarm for the next. It uses provisional delivery text. Public deployment, AI cost and quality, long-duration scheduling, authentication and a public 50-client test remain pending. Before exposing the probe, replace the placeholder binding and page large history reads. Keep credentials outside the repository.
