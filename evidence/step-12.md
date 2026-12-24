# Public acceptance • 24 Dec 2026 IST

[Open Krikbuzz Live](https://krikbuzz-live.krikbuzz-cloud.workers.dev) · [Health](https://krikbuzz-live.krikbuzz-cloud.workers.dev/api/health) · Cloudflare Worker 2ad0e6ab-f0b7-4192-8a1a-2efc6ee09d6e

## Production checks

- [23 HTTP checks and WSS assertions](step12-contract.txt) passed across all required routes, including 401, 403, 404, 409, 422, admin simulation, replay, chat broadcast, score questions and refusal. Synthetic fan activity remains in demo history.
- [Rate and settlement](step12-limits.txt) passed. Five concurrent moderation rejections, one 429 and successful return to moderation after 11 seconds. Closed over rejected. One concurrent entry accepted and one rejected. The 6–10 prediction earned 3 points for 3 runs, independently summed from seven deliveries.
- [50 WSS clients](step12-load.txt) on one Mac and network, ten minutes, five games, seq 438–678 inclusive. All 12,050 receipts arrived in order with zero gaps, duplicates or disconnects. Maximum generation interval 2,501 ms. Post-D1 commit to receipt p95 173.5 ms, maximum 449.5 ms. Estimated timing margin 50.5 ms from half the larger endpoint minimum RTT plus offset drift. Maximum from generation 529.5 ms before margin. These numbers describe the measured network only.
- Ten clients then disconnected for 30 seconds, rejoined from 678, recovered through 690 and continued to 693. Clients checked sequence continuity, the ready cursor and HTTP history. The [gzip JSON trace](step12-receipts.json.gz) includes warm-up events. Filter first < sequence ≤ end.seq. Each row contains client number, sequence, generation, commit and local receipt in milliseconds. Add start.offset to local receipt before subtracting commit.
- Public history audit through 983 across 31 innings matched sequence, runs, wickets, legal balls and valid line choices for all 983. Includes repaired history. Local TypeScript checks, client build and 16 unit tests passed. [UI checks](step-11.md) were local. Desktop and mobile public smoke checks preceded the final server changes.

## Failures and limits

The first timed run on an earlier release failed the receipt-presence assertion for the window 121–360. It did not save per-client details, so the cause is unknown. The repeat added application heartbeats, close diagnostics and raw capture. It did not automatically reconnect during measurement.

Initial cloud commentary batches left missing lines. A local model supplied 32 repairs and 11 later exhausted rows were requeued. The release requests a constrained AI choice for each fresh delivery. Slow, invalid or overdue responses use a matching precomputed local AI selection from 262 entries. The audit verifies content. Live inference and cache shares are unmeasured.

[Free capacity estimates](cloud-feasibility.md) are projections. At one delivery per 2.5 seconds, D1 needs about 69,120 base row writes daily for inserts and commentary before metadata, retries and fan activity. The demo uses a single integer sequence key. No billing changes. Free quota exhaustion can interrupt service. Production daily usage and long-term storage growth still need monitoring. [Reproduction instructions](../cloud/app/README.md).

## Independent 24-hour probe

[Final audit](step12-probe.json) passed from 23 Dec 15:16:04 to 24 Dec 15:16:04 IST. D1 counted 34,444 continuous rows from 269 through 34,712 inclusive under a unique sequence key. Maximum interval 2,896 ms, zero late deliveries. The synthetic probe finished independently of the public app. The app itself has a ten-minute measured load window.
