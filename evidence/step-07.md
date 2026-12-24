# Step 07 • 24 December 2026

The isolated local D1 test used synthetic accounts. Concurrent picks produced one acceptance and one conflict. A first-ball race, locked retries, stored runs, public fields and leaderboard WebSocket parity passed. Chrome checked the Ranks view at 390 and 1440 px. Screenshots use synthetic results.

SQLite checked the settlement statements for all buckets at totals 5, 6, 10 and 11 including wides, repeat settlement, an early chase, six void predictions, and ties by first achievement then user ID. All 14 Vitest cases passed.

From the root run `node cloud/app/settlement-check.mjs` and, after building, `RANKS=true sh cloud/app/test.sh`. Apply migration 0004 to existing local app databases before starting the updated app. No app deployment or changes to the public probe.

The separate probe advanced from 33126 to 33127 at 14:09 IST. Its first hour passed. The longest interval so far was 2896 ms, with zero intervals above three seconds. The final 24-hour audit was still pending.
