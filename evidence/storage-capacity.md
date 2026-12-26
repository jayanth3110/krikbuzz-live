# Storage check · 26 December 2026

The goal is continuous play through 31 January 2027 IST on the existing free deployment. The [free D1 database limit](https://developers.cloudflare.com/d1/platform/limits/) is 500 MB per database. This check uses decimal MB.

## Method

The existing D1 database measured 43.16 MB before rollout. We round this up to 45 MB. One ball every 2.5 seconds gives 34,560 daily deliveries. The 37-day allowance covers 26 December through 31 January inclusive. The [offline rehearsal](../cloud/app/storage-check.mjs) uses SQLite with the application migrations, game and innings rows, seven-digit sequences, scoring writes and a separate commentary update per ball. It uses synthetic outcomes, later sequence widths and the longer valid line per delivery. Delay is the number of additional balls written before updating a commentary row.

| Format | Rows tested | Delay | Bytes per delivery including metadata | Estimated total after 37 days |
| --- | ---: | ---: | ---: | ---: |
| Original | 100,000 | 0 | 590.8 | 800.5 MB |
| Compact | 100,000 | 0 | 232.3 | 342.1 MB |
| Compact | 100,000 | 4 | 243.8 | 356.7 MB |
| Compact | 1,278,720 | 40 | 250.5 | 365.4 MB |

The largest compact estimate leaves about 134.6 MB for fan activity and differences between local and hosted storage. Reproduce with `node --experimental-transform-types cloud/app/storage-check.mjs --full`. This is a storage simulation. It does not predict traffic, AI availability or uninterrupted service.

Wrangler reported 147,011 rows read and 70,160 rows written over the preceding 24 hours for the live database. [D1 Free quotas](https://developers.cloudflare.com/d1/platform/pricing/) are 5 million reads and 100,000 writes per day across the account. Fan activity, other databases and repeated long replays use the remaining quota. Each new ball still costs one delivery insert plus a commentary update and occasional game, innings and settlement writes. No duplicate database, background migration or new paid resources are required.

## Verification

The local suite covered both formats, replay, browser reconnect, prediction settlement, an automatic restart recovery check, model commentary and a question spanning both formats. A private snapshot of 70,571 public deliveries was used for exact field comparisons. The storage encoder reconstructed all 70,571 before rollout. The live database keeps every original delivery in place.

On the public Worker, the original format ended at sequence 70,668. Compact v1 began at 70,669. The first 40 compact JSON bodies averaged 160.2 bytes, against 465.6 bytes in the preceding 110. This body size excludes the SQL row, commentary and related records counted in the capacity test.

A full HTTP replay from zero returned 70,703 consecutive deliveries. Every backed-up record matched, including its commentary. The 132 subsequent deliveries matched the scoring engine and had no observed generation interval over three seconds. A separate check covered the match snapshot, Ask and WebSocket replay. A short regression run connected 50 sockets from sequence 70,665. Each verified at least 49 replayed scores against HTTP across the format boundary and then received five new deliveries in order. This regression did not repeat the [ten-minute timing test](step-12.md).
