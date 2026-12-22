# Krikbuzz Live · Full-stack product requirements

**Approval draft · Refined Design C · Solo · Five working days · ₹0 Google AI spend**

A fan opening `demo` can read the match situation at a glance, predict the next over, follow commentary and chat, then recover every delivery after losing reception. Success requires the mandatory features on one public HTTPS link and a reproducible 20-minute walkthrough. Each carries half the evaluation.

**Scope and assumptions.** The brief says five days and lists 21 Dec 00:00 through 27 Dec 23:59 IST. Use five working days and verify the submission cutoff. Proposed demo format is two five-over innings with simulated teams. No external score feed, wagering or paid services. Hosting at ₹0 is a target pending verification. This document defines the proposed build. No tests or deployment have run.

## 1. Experience to approve

[Mobile](design/mobile.png) · [Desktop](design/desktop.png) · [Scrolled views](design/scroll.png)

The mockups illustrate the same chase. India at 48/2 after 20 legal balls needs 15 from 10 to reach 63. Current rate is 14.40, required rate is 9.00 and progress is 48/63. Names, images and activity are illustrative. Render live figures as text from server data. Use original or licensed artwork separately from the interface.

| Surface | Decisions and acceptance criteria |
|---|---|
| Visual system | Navy #080F1E, mint #79F5C2, coral wickets and a diagonal K motif. Condensed type for score and chase only. Mixed-case labels, consistent uppercase team codes, tabular figures. Text and icons accompany status colours. |
| Mobile | Open directly on Live. Reduce the original C hero height by about 20%. Keep the prediction deadline visible and use three full-width choices at least 48px high. On short screens allow vertical scrolling. Bottom navigation offers Live, Scorecard, Ranks and Chat. |
| Desktop | At 1024px and above use roughly two-thirds for match, players, Ask and commentary. Reserve one-third for predictions, rankings and chat. One Scorecard destination in the header. Below this breakpoint use the mobile flow. |
| Reading mode | When the hero leaves view, pin score, overs, status and chase above the feed. Restore on return. Keep the reader's position on incoming deliveries and offer Jump to live. Display the full available feed below the strip. |
| Scorecard | Separate innings, batting runs and balls, strike rate, bowling overs, runs, wickets and economy, extras and wicket timeline. Show first-innings totals before a target exists. Show result and retain the previous game when the loop resets. |
| Participation | Guests watch, read chat and ranks, and ask within quota. Sign in or register to post or predict. Preserve drafts through login and recheck the prediction window. Show pending, accepted, locked, awarded or void. Personal rank and history remain available after reload. |
| Ask and chat | Offer Top scorer? and Last over? when data exists. Return answer with score context. Preserve failed messages for retry. Explain moderation and show the rate-limit countdown. Hide mic and bell until the relevant bonus works. |
| Accessibility and failures | Test 360, 390, 768 and 1440px, keyboard-only, screen reader, reduced motion and 200% zoom. Visible focus, labelled controls, polite score updates and no focus theft. Use skeletons, meaningful empty states and retry. Show stale timestamp offline, suppress writes and resume only after replay. |

## 2. Stack and storage

| Layer | Proposed implementation |
|---|---|
| Client | React, TypeScript, Vite and Tailwind. One match store merges HTTP snapshots and WebSocket events by sequence. Store public snapshot and cursor together. |
| API and hub | Node.js, TypeScript, Fastify and ws on one continuously running service. Serve built client, HTTPS API and WSS from the same origin. Validate input and isolate sockets by match. |
| Simulation | One scheduled writer per match with database ownership lock. Admin actions use the same writer. PostgreSQL transactions protect score, prediction locks and settlement. |
| AI | Server-only Gemini free project, bounded queue and asynchronous commentary worker. Chat moderation completes before publication. Ask uses approved statistical queries. |
| Delivery | Versioned PostgreSQL migrations, environment-based configuration, Vitest, integration tests against PostgreSQL, Playwright and a WebSocket load harness. |

### Persistent records and invariants

| Records | Required fields and rules |
|---|---|
| Users | ID, unique normalized email, name, password hash, role, created time. Public responses omit hashes. |
| Matches, games, innings | Stable match ID, current game, last sequence, next due time, teams, roster, target, active batters, bowler and score snapshot. Keep immutable game history. Innings IDs increase across loops. Display local innings 1 or 2. |
| Balls | Unique (match, seq), game, innings, over, delivery index, legal count, batter, non-striker, bowler, bat runs, extra type and runs, wicket detail, legality, post-ball score and timestamp. Index by innings and over. |
| Predictions | Unique (match, innings, over, user), bucket, accepted time, result and points. Derive cumulative match ranks from settled predictions. |
| Chat | Approved message ID, match, author, plain text and time. Index by match and ID for catch-up. Persist rolling submission timestamps separately. |
| AI work | Job status, attempts and next retry. One commentary record per match and sequence with source and validation state. Never retain rejected chat in AI job logs. |

## 3. Public contract

Preserve the evaluator's exact routes. In the table, **M** expands to `/api/matches/:id`. JSON responses use stable field names. Proposed error responses include a machine code and readable message. Return 400 for invalid inputs, 401 for missing or expired credentials on protected routes, 403 for insufficient role and 404 for unknown matches.

| Method and path | Input → response |
|---|---|
| GET /api/health | {"status":"ok"} |
| POST /api/auth/signup | email, password, name → token, user |
| POST /api/auth/login | email, password → token, user |
| GET /api/matches | List including demo, teams, innings, score, lastSeq, current over and next eligible prediction target |
| GET M/balls?since=seq | {"balls":[…]} with every sequence strictly greater than since, ascending. Default zero. Empty array when current. |
| WSS /ws?matchId=demo&since=seq | Each delivery includes type "ball", integer seq, matchId, innings, over, runs, extras, wicket, legal, score and timestamp. Use separate event types for commentary, chat, leaderboard and replay completion. |
| POST M/predictions | Bearer fan, innings, over, bucket exactly "0-5", "6-10" or "11+" → accepted prediction. Return 409 for duplicate, stale or closed target. |
| GET M/leaderboard | Ranked public names and points for the match. No emails. |
| POST M/chat | Bearer fan, text → approved message. Abuse 422, rate limit 429 with retry delay, unavailable moderation 503. |
| POST M/ask | question → {"answer":"..."} including a plain refusal for unsupported questions |
| POST M/simulate | Bearer admin → advance one delivery through the normal writer. No public pause or reset. |

Additional GET routes under M supply a consistent snapshot with recent balls, scorecard, chat history after a message ID and the signed-in fan's predictions. Mark supplemental fields in API documentation. Keep match sequence separate from chat and AI update IDs.

## 4. Build sequence and verification

Start after approval. Complete each numbered step with a focused commit, reproducible checks and recorded outcome. Treat the day labels as a proposed schedule. Fix failed mandatory checks before starting optional work.

### Day 1 · Prove deployment and identity

**01 — Feasibility.** Confirm a no-charge host can sustain a background process, persistent PostgreSQL, HTTPS and WSS without idle sleep. Check Gemini project eligibility, billing status and actual limits. Test representative commentary, question and moderation calls using synthetic data. If hosting or model access fails, record the gap before committing to that provider. Never enable billing.

**02 — Foundation.** Establish client, server, shared event definitions, migrations, test database, demo fixture and environment example. Deploy a minimal public shell after deployment authorization. Verify health, WebSocket upgrade and database persistence after restart.

**03 — Auth and roles (M1).** Hash passwords with Argon2id. Issue expiring signed bearer tokens, keep them in memory and clear on logout. Force fan role on signup, provision admin separately and check current role server-side. Test duplicate email, wrong password, expired token, submitted admin role, fan denial and successful admin simulation once the writer exists.

### Day 2 · Deliver one reliable live match

**04 — Scoring engine and simulator (M2).** Target one delivery every 2.5 seconds, with no gap over three seconds during normal play or loop transitions. Under a match row lock allocate lastSeq + 1, append the ball, update snapshot, settle applicable predictions and enqueue commentary atomically. Broadcast after commit. Resume from durable state on restart.

- Six legal deliveries complete an over. Wides and no-balls add extras without consuming a legal ball. Attribute bat runs separately. Rotate strike for odd completed runs and at over end. Replace dismissed batters. Record shot or dismissal detail only when simulated.
- Display overs as complete overs plus remaining legal balls. Current rate = 6 × runs / legal balls. Target = first innings total + 1. Required rate = 6 × runs needed / balls remaining. Handle zero denominators explicitly.
- End at 30 legal balls, ten wickets or successful chase. Record wins and ties. Resume a new game without resetting seq. Test illegal first balls, last-ball wickets, early wins, extras, ties, restart and two concurrent writers. Rebuild scores from history and compare.

**05 — Realtime and replay (M3).** Load snapshot at sequence S and subscribe with since=S. Register socket in buffering mode before reading the committed high-water mark H. Stream S < seq ≤ H in order. Drain buffered events above H, deduplicate and switch to live delivery without yielding during handoff. Recover a missed post-commit broadcast from stored rows using the hub cursor. On process restart reconnect from the last contiguous client cursor.

Use heartbeat, bounded queues and reconnect backoff with jitter. Close lagging sockets for replay instead of blocking peers. Ignore duplicates, pause on gaps and request missing events. Refresh chat, rankings and delayed commentary separately after replay. Verify reconnect during a new ball, across a loop, after restart and with an empty backlog. Run the first 50-client test now.

**06 — Live UI (M7).** Bind Design C to real state, including sticky score, current over, commentary, scorecard and reconnect banner. Confirm the illustrated 48/2 fixture reconciles exactly. Check layouts with long names, illegal deliveries, slow loading and absent artwork.

### Day 3 · Participation

**07 — Predictions and ranks (M4).** Publish one eligible target with one-based over and stable innings ID. Keep it open until its first delivery, even if that delivery is illegal. At 3.2 overs, over 5 is next. After four more legal balls display “Closes on next delivery”. Publish next innings over 1 during the final over. Recheck target under the same lock as the ball writer.

Include extras. Score 10 for exact, 3 for adjacent and 0 otherwise. Void unfinished or unplayed overs when an innings ends. Settle pending rows once, then broadcast totals. Sort ties by earliest achievement then stable user ID. Test totals 5, 6, 10 and 11, all bucket combinations, simultaneous duplicate submissions, lock races, retries and a chase ending early.

**08 — Fan chat (M5).** Validate trimmed plain text, count submissions atomically per user across connections and allow five in any rolling ten seconds. Apply local abuse screening followed by AI moderation. Publish only after approval and storage. Test five accepted messages, sixth rejected, recovery after expiry, abusive input returning 422, benign cricket banter, cross-match isolation and moderation timeout.

### Day 4 · Grounded AI and product polish

**09 — Commentary (M6a).** Generate one concise line per delivery outside the score path. Batch independent structured ball descriptions with sequence IDs. Allow only facts recorded for that delivery. Validate response coverage and event consistency, reject invented players, shot locations and figures. Persist the line and update its feed row by seq. Retry missing IDs with a bound. Test delayed, malformed and unavailable responses while measuring uninterrupted delivery cadence.

**10 — Ask (M6b).** Gemini selects from allowed intents and scopes. Server executes parameterized calculations at a fixed sequence and renders names and figures from stored results. Default top scorer to the current game across both innings, including ties. Support current score, wickets, last completed over, runs needed and run rates. Clarify ambiguous requests and decline unsupported facts, future outcomes or missing data. Test ties, no balls, a changed score, a false premise and attempts to override the allowed queries.

**11 — Usability pass.** Test signup from a prediction, expired sessions, late submissions, offline return, reading older commentary and keyboard chat entry. Ensure slow AI never blocks live score or navigation. Compare phone and desktop against the visual references.

### Day 5 · Release and walkthrough

**12 — Public-link acceptance.** Run the full route suite against the deployed URL. Connect 50 independent WSS clients for at least ten minutes spanning multiple loops. Record synchronized server commit and client receipt timestamps, clock uncertainty, maximum delay, p95, gaps, duplicates and delivery intervals. Pass only if every connected client receives every live ball within one second and simulator gaps stay within three seconds. Repeat separately with deliberate disconnects. Compare recovered sequences to HTTP history and ensure replay precedes new live events. Keep measured results and failures in the release report.

**13 — Operations and handoff.** Monitor last ball age, connected sockets, send backlog, database latency, AI queue age and quota errors. Redact secrets and user text. Keep database backups, test restart and document rollback to the last compatible build. Deliver URL, source history, setup and migration instructions, sample environment keys without values, test commands and evidence. Rehearse the walkthrough with 3 minutes for product, 5 for replay, 4 for predictions and roles, 4 for AI grounding and 4 for tests and scale.

## 5. Zero-cost AI decision

Use only an eligible [Gemini free-tier model](https://ai.google.dev/gemini-api/docs/pricing) on a dedicated project with [billing unlinked](https://ai.google.dev/gemini-api/docs/billing). Keep keys server-side. Verify [actual limits](https://ai.google.dev/gemini-api/docs/rate-limits), set shared request and token ceilings below them, reserve capacity for moderation and Ask, and stop calls on exhaustion. No paid failover. Verify [Google’s audience, region and data terms](https://ai.google.dev/gemini-api/terms) before activation. Keep personal, sensitive and confidential content out of free-tier prompts. Withhold uncertain submissions. If audience eligibility fails, assess local inference on existing compute.

At 2.5 seconds per delivery, individual requests would require **34,560 calls per day** before chat and Ask. Free capacity is unverified. Measure sustainable batch size, latency and daily allowance on day one. If needed, evaluate a local model for continuous generation. Use reviewed AI-authored templates filled only from the delivery as a visible fallback. Track fresh and fallback coverage separately. Reused lines cannot demonstrate fresh inference for every ball, so M6 remains at risk if capacity is insufficient.

On quota exhaustion, answer supported Ask phrases from stored statistics and refuse unknown requests. Cache by game, scope, intent and sequence. Hold unverified chat and return a retryable error if no moderation model is available. Record this as degraded service during testing.

## 6. Optional work after mandatory checks

1. **Offline PWA** — Cache the public shell and last scorecard only. Reopen offline with timestamp, then reconcile on reconnect.
2. **Voice Ask** — Offer on supported devices with permission, editable transcript and text fallback.
3. **G2** — Save exactly three verified highlights per completed innings. Link each to a delivery or aggregate.
4. **Wicket push** — Opt-in subscriptions, unsubscribe and deduplication by match and seq.
5. **G1** — Two hub instances, one simulator owner, Redis pub/sub and PostgreSQL gap recovery. Verify clients split across instances and recovery from subscriber interruption.

At 100,000 fans, measure outbound bandwidth, socket memory, slow-consumer queues and simultaneous replay demand first. Share serialized events, cache recent replay ranges, stagger reconnects and scale hubs horizontally. Generate commentary once per delivery regardless of audience. These are capacity hypotheses pending measurement.
