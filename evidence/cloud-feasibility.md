# Krikbuzz Live • 23 December 2026 • Cloudflare Free

The Worker and D1 database are both named krikbuzz-probe. Synthetic data only. Billing was left unchanged. The account owner confirmed Free with no card.

## Simulator

An alarm alone missed the three-second target. The [baseline](alarm-only.json) recorded a 3,754 ms gap. The updated Worker preserves D1 history. The gap from seq 268 to 269 was 2,554 ms. A fresh window started at seq 269 on 23 December at 15:16:04 IST. The [live report](https://krikbuzz-probe.krikbuzz-cloud.workers.dev/probe) computes the hour and day timing checks and audits stored sequence continuity at completion. The run ends on 24 December at 15:16:04 IST. The cloud test does not depend on the Mac. Check actual restart coverage separately. Timer availability during a platform restart is unproven.

## WebSockets

The [baseline](cloud-fanout.txt) covered 240 consecutive balls in ten minutes across 50 clients on one connection network. All 12,000 deliveries arrived in order. The worst latency estimate was 827.5 ms with a 35 ms margin. Ten clients disconnected after seq 242, recovered through seq 255 and continued through seq 257. The HTTP history check also confirmed contiguous seq 243–275 across deployment. The client test now explicitly rejects gaps in HTTP history.

## AI

[Measurements](cloud-ai.txt) from Workers AI Granite 4.0 H Micro include every prompt variant. Synthetic fixtures repeat patterns and names. These are feasibility checks. Production quality and daily demand remain unmeasured.

- The batch prompt echoed inputs and sometimes introduced numbers. Single-ball free text added events such as an edge. Restricting choices to two verified endings for each result gave 94 exact matches and six capitalization differences. After case normalization all 100 matched. This tests AI phrase selection only. The simulator uses provisional text.
- Initial moderation returned no acceptable labels. With examples it classified 50/50 correctly. Descriptive intent labels matched 30/30. Compute answers from D1 and reject unsupported questions. No end-to-end Q&A was tested.
- Four of five first summaries were truncated. One reversed wickets and runs. All five shorter summaries finished, but two used ambiguous batting notation. Render figures directly from the scorecard before releasing summaries.
- At 34,560 balls a day the constrained prompt projects to 5,487 neurons. Adding one daily sample of 50 messages, 30 questions and five short summaries gives about 5,500. Each additional message, question and summary averaged 0.130, 0.157 and 0.338 neurons respectively. Retries add usage. Monitor the [10,000-neuron daily allowance](https://developers.cloudflare.com/workers-ai/platform/pricing/). The [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/pricing/) apply separately. A single continuously active 128 MB object projects to 10,800 of 13,000 GB-s daily.

## Updated deployment

The [repeat test](cloud-timer-fanout.txt) recorded all 12,000 deliveries, p95 216 ms and maximum 515 ms with an estimated margin of 39 ms. Ten clients resumed from 521, replayed through 533 and continued to 536. The [timing snapshot](timer-snapshot.json) shows 271 balls with a 2,523 ms maximum gap and zero viewers after the test. The full day is pending.
