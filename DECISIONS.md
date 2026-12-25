# How Krikbuzz Live was built

## Product decisions

| Decision | Reason | Trade-off |
| --- | --- | --- |
| Choose [Design C](Krikbuzz-Live-PRD.md) after comparing mobile and desktop mockups | The score, current over and next prediction need to be visible quickly on a phone. Desktop has room for rankings and chat alongside the match. | On mobile, deeper statistics and chat take a separate tap. |
| Keep the required `demo` simulator as the match source | A judge can open the link between real fixtures, see a chase and test a reconnect. The same feed drives predictions and AI. | All scores are simulated. Real fixtures and live sports providers are outside this release. |
| Use Cloudflare Free without a payment card | The public demo needs to keep running with the developer’s Mac switched off. A Durable Object can coordinate one match and its connected fans. | Daily limits apply. The [24-hour test](evidence/step12-probe.json) covers the simulator only. |

## Where AI helped

The developer selected the design, set the cost and hosting constraints, approved the simulator scope and reviewed the project in stages. AI assistance covered design exploration, planning, code, test automation, troubleshooting and documentation. The [acceptance report](evidence/step-12.md) records what the automated checks verified.

The running app uses AI for different tasks. The model selects a commentary phrase, checks the meaning of supported questions and classifies chat. The server owns the score, legal ball count, prediction locks, points, roles and sequence order. A model response cannot change those records.

## Three implementation decisions

**What happens when a fan loses the network?** Suppose the [browser](src/main.tsx) applied ball 100. It reconnects with `since=100`. The [hub](cloud/app/hub.ts) registers the socket before reading the latest committed sequence. If that sequence is 105, the hub replays 101–105 while queuing any newer deliveries. It then drains the queue and sends `ready`. If the queue reaches 64 pending balls, the next arrival closes the slow connection so it can resume from its own cursor. [Hub tests](tests/hub.test.ts) exercise ordering.

**How does an answer stay accurate during live play?** [Ask](cloud/app/ask.ts) pins the current game and sequence before inference. A new ball during inference belongs to the next question. [Server logic](server/questions.ts) computes the answer from the bounded history and refuses unsupported requests. A model label cannot supply a score. [Question tests](tests/questions.test.ts) cover edge cases.

**What breaks first at 100,000 fans?** The likely bottleneck is one coordinator iterating over every socket, especially when many fans reconnect together. This is a hypothesis. The public test measured 50 clients. A larger deployment could keep one ordered match writer, distribute committed events to multiple broadcast workers and serve replay in bounded pages. Measure send time, queue depth, reconnect rates and database reads before sizing it.

## What failed during testing

- An alarm-only simulator had a 3,754 ms gap. A timer with a recovery alarm and a shared deadline brought the longest observed [24-hour gap](evidence/step12-probe.json) to 2,896 ms.
- Free-form commentary invented details. The [model trials](evidence/cloud-feasibility.md) led to two permitted phrases per outcome. Public runs also exposed missing lines. [Commentary](cloud/app/commentary.ts) now checks cached AI selections against the delivery when live inference is slow or invalid. The content audit cannot tell how often the cache was used.
- The first public load run missed receipts and lacked enough diagnostics to establish why. The [repeat test](evidence/step-12.md) added client heartbeats, close logging and receipt timestamps. Every measured delivery arrived in order. The original cause is still unknown.
