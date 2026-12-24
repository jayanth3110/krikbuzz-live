# Krikbuzz Live · Master PRD

**Final planning baseline · 22 December 2026 · Solo · Design C · ₹0 · No payment card**

Build a mobile-first match centre for one simulated Australia vs India match. Open the public link and follow the score immediately. Fans can predict an over, compete for points, chat and ask about recorded play. Anyone who reconnects must recover every delivery in order. The match ID is `demo`. Each game has two five-over innings. The next game starts automatically.

**Delivery window.** Plan development for 23–27 December IST. The original brief lists 21–27 December and calls it five days. Aim to submit before 27 December, 11:59 PM IST. Half the evaluation is the public project and half is a 20-minute walkthrough. The developer must understand every line shipped.

**Scope.** One public HTTPS address must work with the owner's Mac switched off. Exclude real-world feeds, actual fixtures, video, betting, payments, native apps and multiple simultaneous matches. No paid tiers, trials requiring payment details or automatic upgrades. Previous local work is reference material. Its tests do not certify the proposed cloud build.

## 1. People and access

Anyone can visit from any location. Signing in determines identity. The server determines permissions. Guest is a session state. Only fan and admin are stored account roles.

| Capability | Guest | Fan | Admin |
|---|---|---|---|
| Open the link, follow scores, watch replay, read chat and rankings | Yes | Yes | Yes |
| Ask Krik AI within limits | Yes | Yes | Yes |
| Post, predict and see personal history | Sign in first | Yes | Yes, same rules |
| See operations metrics and trigger a manual delivery | No | No | Yes |

**Owner policy.** The project owner is the only intended admin. Before public launch, create the owner's account privately, confirm its immutable user ID and promote it through a restricted database operation. Check that exactly one admin exists. No automatic promotion for the first account, matching display name or supplied email. Expose no public role selector or promotion endpoint. A judge enters as a guest and can register as a fan. Demonstrate admin actions during the walkthrough without sharing credentials.

## 2. Design C · Matchday

| Screen | Mobile | Desktop |
|---|---|---|
| Live match | [View](design/matchday-mobile.png) | [View](design/matchday-desktop.png) |
| Scorecard and summary | [View](design/scorecard-mobile.png) | [View](design/scorecard-desktop.png) |
| Predictions and ranks | [View](design/predictions-mobile.png) | [View](design/predictions-desktop.png) |
| Fan chat | [View](design/chat-mobile.png) | [View](design/chat-desktop.png) |
| Krik AI | [View](design/krik-ai-mobile.png) | [View](design/krik-ai-desktop.png) |
| Sign in and register | [View](design/auth-mobile.png) | [View](design/auth-desktop.png) |
| Profile and admin | [View](design/profile-admin-mobile.png) | [View](design/profile-admin-desktop.png) |
| Loading, offline and recovery | [View](design/states-mobile.png) | [View](design/states-desktop.png) |

[Compact scoreboard on scroll](design/scroll.png). Written requirements take precedence over placeholder labels and sample data. Apply all recovery states on both screen sizes.

The mockups illustrate the same chase. India at 48/2 after 20 legal balls needs 15 from 10 to reach 63. Current rate is 14.40, required rate is 9.00 and progress is 48/63. Names, images and activity are illustrative. Render live figures as text from server data. Use original or licensed artwork separately from the interface.

| Surface | Decisions and acceptance criteria |
|---|---|
| Visual system | Anton headings, Inter body, Lucide icons. Navy #050E1B, mint #78F6C5, coral wickets and a diagonal K motif. Condensed type for score and chase only. Mixed-case labels, consistent uppercase team codes, tabular figures. Text and icons accompany status colours. |
| Mobile | Open directly on Live. Reduce the original C hero height by about 20%. Keep the prediction deadline visible and use three side-by-side choices at least 48px high, stacking if text size requires it. On short screens allow vertical scrolling. Bottom navigation offers Live, Scorecard, Ranks and Chat. |
| Desktop | At 1024px and above use roughly two-thirds for match, players, Ask and commentary. Reserve one-third for predictions, rankings and chat. Header links to Live match, Scorecard, Leaderboard, Fan chat and Krik AI. On mobile, open Krik AI through Ask on Live. Below this breakpoint use the mobile flow. |
| Reading mode | When the hero leaves view, pin score, overs, status and chase above the feed. Restore on return. Keep the reader's position on incoming deliveries and offer Jump to live. Display the full available feed below the strip. |
| Scorecard | Separate innings, batting runs, balls, fours, sixes, dismissal details and strike rate, bowling overs, runs, wickets and economy, extras and wicket timeline. Show first-innings totals before a target exists. Show result and retain the previous game when the loop resets. |
| Participation | Guests watch, read chat and ranks, and ask within quota. Sign in or register to post or predict. Preserve drafts through login and recheck the prediction window. Show pending, accepted, locked, awarded or void. Personal rank and history remain available after reload. |
| Ask and chat | Offer Top scorer? and Last over? when data exists. Return answer with score context. Preserve failed messages for retry. Explain moderation and show the rate-limit countdown. Hide mic and bell until the relevant bonus works. |
| Accessibility and failures | Test 360, 390, 768 and 1440px, keyboard-only, screen reader, reduced motion and 200% zoom. Visible focus, labelled controls, polite score updates and no focus theft. Use skeletons, meaningful empty states and retry. Show stale timestamp offline, suppress writes and resume only after replay. |

**Account screens.** Use a mobile bottom sheet or desktop dialog with a guest exit. Return focus and preserve the intended action after login. Require confirmation before submitting a saved pick. Profile shows rank, points, exact picks divided by settled picks, history, reduced motion, supported alert settings and logout. Admin shows actual status, last sequence, connected sockets, interval, measured quota usage when available and a clearly labelled manual delivery action. Never substitute sample metrics for missing data.

## 3. Cloud architecture

| Layer | Decision |
|---|---|
| Client | React, TypeScript, Vite, Tailwind CSS. Serve static assets and API from one stable workers.dev address. Cache the public snapshot with its matching sequence. |
| API | Cloudflare Workers Free with Hono, typed validation and signed expiring bearer tokens. Enforce roles at every protected route. Keep secrets in Worker bindings. |
| Match coordinator | One SQLite-backed Durable Object per match owns the timer, ordered writes, WebSocket connections and replay handoff. Only this object may advance the match. |
| Storage | Cloudflare D1 holds permanent game records, users, chat and predictions. Use versioned migrations and atomic D1 batches. Keep the simulator's wake-up alarm in Durable Object storage. Reconstruct the latest state from the last committed delivery after a restart. |
| AI | Workers AI on the free allowance only. Choose a supported model after measuring quality and consumption. Queue commentary separately from broadcasts. Moderate before chat publication. |
| Quality | Git, Vitest, isolated integration data, Playwright, WebSocket load tests and a release checklist. Keep evidence for the actual deployed revision. |

### Persistent records and invariants

| Records | Required fields and rules |
|---|---|
| Users | ID, unique normalized email, name, password hash, role, created time. Public responses omit hashes. |
| Matches, games, innings | Stable match ID, current game, last sequence, next due time, teams, roster, target, active batters, bowler and score snapshot. Keep immutable game history. Innings IDs increase across loops. Display local innings 1 or 2. |
| Balls | Unique (match, seq), game, innings, over, delivery index, legal count, batter, non-striker, bowler, bat runs, extra type and runs, wicket detail, legality, post-ball score and timestamp. Index by innings and over. |
| Predictions | Unique (match, innings, over, user), bucket, accepted time, result and points. Derive cumulative match ranks from settled predictions. |
| Chat | Approved message ID, match, author, plain text and time. Index by match and ID for catch-up. Persist rolling submission timestamps separately. |
| AI work | Job status, attempts and next retry. Use the delivery sequence to identify pending commentary and save validated results in batches. Avoid extra per-ball job writes where possible. Never retain rejected chat in AI job logs. |

## 4. Public contract

Preserve the evaluator's exact routes. In the table, **M** expands to `/api/matches/:id`. JSON responses use stable field names. Proposed error responses include a machine code and readable message. Return 400 for invalid inputs, 401 for missing or expired credentials on protected routes, 403 for insufficient role and 404 for unknown matches.

| Method and path | Input → response |
|---|---|
| GET /api/health | {"status":"ok"} |
| POST /api/auth/signup | email, password, name → token, user |
| POST /api/auth/login | email, password → token, user |
| GET /api/matches | List including demo, teams, innings, score, lastSeq, current over and next eligible prediction target |
| GET M/balls?since=seq | {"balls":[…]} with every sequence strictly greater than since, ascending. Default zero. Empty array when current. |
| WSS /ws?matchId=<id>&since=<seq> | Each delivery includes type "ball", integer seq, matchId, innings, over, runs, extras, wicket, legal, score and timestamp. Use separate event types for commentary, chat, leaderboard and replay completion. |
| POST M/predictions | Bearer fan or admin, innings, over, bucket exactly "0-5", "6-10" or "11+" → accepted prediction. Return 409 for duplicate, stale or closed target. |
| GET M/leaderboard | Ranked public names and points for the match. No emails. |
| POST M/chat | Bearer fan or admin, text → approved message. Abuse 422, rate limit 429 with retry delay, unavailable moderation 503. |
| POST M/ask | question → {"answer":"..."} including a plain refusal for unsupported questions |
| POST M/simulate | Bearer admin → advance one delivery through the normal writer. No public pause or reset. |

Additional GET routes under M supply a consistent snapshot with recent balls, scorecard, chat history after a message ID and the signed-in fan's predictions. Mark supplemental fields in API documentation. Keep match sequence separate from chat and AI update IDs.

## 5. Build sequence and verification

Start on 23 December IST with feasibility checks. Preserve the earlier prototype in Git. Complete each numbered step with a focused commit, reproducible checks and recorded outcome. Treat the day labels as a proposed schedule. Fix failed mandatory checks before starting optional work.

### Day 1 · 23 Dec · Prove deployment and identity

**01 — Feasibility.** Verify no-card Free access and measure AI first. After deployment authorization, start a small cloud simulator test and the 24-hour observation in section 6. Keep working on independent screens during the observation. Mark the architecture provisional until the tests pass.

**02 — Foundation.** Establish the client, Worker, Durable Object, D1 migrations, test fixtures and environment documentation. Check public health, HTTPS, WSS upgrade, durable restart and the same URL after redeployment. Keep the Mac offline during a cloud-only availability check.

**03 — Auth and roles (M1).** Use a vetted Workers-compatible password hashing implementation with unique salts and benchmark its CPU cost on Free. Never weaken hashing to fit a quota. Issue expiring signed tokens, keep them in memory and clear them at logout. Check current roles server-side. Test duplicate email, wrong password, expired token, attempted admin signup, fan denial and successful owner simulation.

### Day 2 · 24 Dec · Deliver one reliable live match

**04 — Scoring engine and simulator (M2).** Target one delivery every 2.5 seconds, with no gap over three seconds during normal play or loop transitions. Serialize all simulation and prediction operations in the coordinator, including across asynchronous database calls. Allocate lastSeq + 1 and commit the delivery with its score snapshot, settlement and pending commentary marker in one D1 batch. Guard against duplicate timer and alarm invocations using the expected sequence and due time. Broadcast after commit. Resume from durable state on restart.

- Six legal deliveries complete an over. Wides and no-balls add extras without consuming a legal ball. Attribute bat runs separately. Rotate strike for odd completed runs and at over end. Replace dismissed batters. Record shot or dismissal detail only when simulated.
- Display overs as complete overs plus remaining legal balls. Current rate = 6 × runs / legal balls. Target = first innings total + 1. Required rate = 6 × runs needed / balls remaining. Handle zero denominators explicitly.
- End at 30 legal balls, ten wickets or successful chase. Record wins and ties. Resume a new game without resetting seq. Test illegal first balls, last-ball wickets, early wins, extras, ties, restart and two concurrent writers. Rebuild scores from history and compare.

**05 — Realtime and replay (M3).** Load snapshot at sequence S and subscribe with since=S. Register socket in buffering mode before reading the committed high-water mark H. Stream S < seq ≤ H in order. Drain buffered events above H, deduplicate and switch to live delivery without yielding during handoff. Recover a missed post-commit broadcast from stored rows using the hub cursor. On process restart reconnect from the last contiguous client cursor.

Use heartbeat, bounded queues and reconnect backoff with jitter. Close lagging sockets for replay instead of blocking peers. Ignore duplicates, pause on gaps and request missing events. Refresh chat, rankings and delayed commentary separately after replay. Verify reconnect during a new ball, across a loop, after restart and with an empty backlog. Run the first 50-client test now.

**06 — Live UI (M7).** Bind Design C to real state, including sticky score, current over, commentary, scorecard and reconnect banner. Confirm the illustrated 48/2 fixture reconciles exactly. Check layouts with long names, illegal deliveries, slow loading and absent artwork.

### Day 3 · 25 Dec · Participation

**07 — Predictions and ranks (M4).** Publish one eligible target with one-based over and stable innings ID. Keep it open until its first delivery, even if that delivery is illegal. At 3.2 overs, over 5 is next. After four more legal balls display “Closes on next delivery”. Publish next innings over 1 during the final over. Recheck the target inside the same serialized operation queue used by the ball writer.

Include extras. Score 10 for exact, 3 for adjacent and 0 otherwise. Void unfinished or unplayed overs when an innings ends. Settle pending rows once, then broadcast totals. Sort ties by earliest achievement then stable user ID. Test totals 5, 6, 10 and 11, all bucket combinations, simultaneous duplicate submissions, lock races, retries and a chase ending early.

**08 — Fan chat (M5).** Validate trimmed plain text, count submissions atomically per user across connections and allow five in any rolling ten seconds. Apply local abuse screening followed by AI moderation. Publish only after approval and storage. Test five accepted messages, sixth rejected, recovery after expiry, abusive input returning 422, benign cricket banter, cross-match isolation and moderation timeout.

### Day 4 · 26 Dec · Grounded AI and product polish

**09 — Commentary (M6a).** Generate one concise line per delivery outside the score path. Batch independent structured ball descriptions with sequence IDs. Allow only facts recorded for that delivery. Validate response coverage and event consistency, reject invented players, shot locations and figures. Persist the line and update its feed row by seq. Retry missing IDs with a bound. Test delayed, malformed and unavailable responses while measuring uninterrupted delivery cadence.

**10 — Ask (M6b).** The model selects from allowed intents and scopes. Server executes parameterized calculations at a fixed sequence and renders names and figures from stored results. Default top scorer to the current game across both innings, including ties. Support current score, wickets, last completed over, runs needed and run rates. Clarify ambiguous requests and decline unsupported facts, future outcomes or missing data. Test ties, no balls, a changed score, a false premise and attempts to override the allowed queries.

**11 — Usability pass.** Test signup from a prediction, expired sessions, late submissions, offline return, reading older commentary and keyboard chat entry. Ensure slow AI never blocks live score or navigation. Compare phone and desktop against the visual references.

### Day 5 · 27 Dec · Release and walkthrough

**12 — Public-link acceptance.** Run the full route suite against the deployed URL. Connect 50 independent WSS clients for at least ten minutes spanning multiple loops. Record synchronized server commit and client receipt timestamps, clock uncertainty, maximum delay, p95, gaps, duplicates and delivery intervals. Pass only if every connected client receives every live ball within one second and simulator gaps stay within three seconds. Repeat separately with deliberate disconnects. Compare recovered sequences to HTTP history and ensure replay precedes new live events. Keep measured results and failures in the release report.

**13 — Operations and handoff.** Monitor last ball age, connected sockets, send backlog, database latency, AI queue age and quota errors. Redact secrets and user text. Keep database backups, test restart and document rollback to the last compatible build. Deliver URL, source history, setup and migration instructions, sample environment keys without values, test commands and evidence. Rehearse the walkthrough with 3 minutes for product, 5 for replay, 4 for predictions and roles, 4 for AI grounding and 4 for tests and scale.

## 6. Free-tier feasibility and release criteria

These are estimates for planning. Record observed consumption, latency and failures separately. Run on a dedicated Free account with no paid add-ons. Stop if asked for a card. Never bypass quotas or switch to a paid provider.

| Risk | Validation and pass condition | If it fails |
|---|---|---|
| AI supply | Measure 100 commentary lines, 50 chat messages, 30 questions and 5 summaries. Include retries. Project a full day at 34,560 deliveries plus measured fan demand against 10,000 neurons/day. Initial commentary budget 6,500 neurons, about 0.188 per ball. Verify every line against its own ball. | Shorten prompts, batch independent deliveries, cache identical questions at the same sequence and defer summaries. Evaluate another no-card model only if needed. Mark fallback lines and report any missing AI coverage as an M6 gap. |
| Simulator | Use an active timer with a durable recovery alarm. Run one hour, then 24 hours spanning idle periods with zero viewers, spectators, restarts and transitions. Measure maximum interval, sequence gaps and duplicates. Require no interval over 3 seconds and no missed or repeated ball. | Investigate timer drift, cold starts and database stalls. A delayed alarm can break cadence. Backfilling records does not pass the timing test. Record failures before changing architecture. |
| Live delivery | Run the 50-client public test in step 12. Disconnect 10 for 30 seconds, reconnect and compare their exact sequences with stored history. A 100-client run is optional. | Share serialized payloads, bound queues, remove per-viewer queries and isolate inference. Measure again. |
| Capacity | A continuously active 128 MB object uses about 10,800 of 13,000 GB-seconds/day. One alarm per delivery implies 34,560 alarm invocations and 34,560 Durable Object storage writes. D1 has a separate 100,000 daily row-write allowance. One insert plus one commentary update per ball already uses 69,120 D1 writes before indexes or fan activity. | Measure actual writes, reads, request counts, CPU and storage growth. Combine updates, reduce redundant indexes and batch commentary. No silent loss of replay history. Report projected exhaustion and preserve an export before any retention change. |

**Failure behaviour.** Keep live scoring independent of AI. If moderation fails, withhold the message and allow retry. Answer supported Ask questions from stored facts and refuse unknowns. Save drafts during rate limits. Restore live status only after missed deliveries are reconciled. Display cached data with an IST timestamp when offline.

**Provider references.** Recheck allowances before launch using [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [alarm timing](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/). Free hosting carries no project-specific uptime guarantee.

## 7. Scope after mandatory checks

Prioritise the offline scorecard, voice and G2. Attempt push if time permits. Defer G1.

1. **Offline PWA** — Cache the public shell and last scorecard only. Reopen offline with timestamp, then reconcile on reconnect.
2. **Voice Ask** — Offer on supported devices with permission, editable transcript and text fallback.
3. **G2** — Save exactly three verified highlights per completed innings. Link each to a delivery or aggregate.
4. **Wicket push** — Opt-in subscriptions, unsubscribe and deduplication by match and seq.
5. **G1** — Two hub instances, one simulator owner, Redis pub/sub and database gap recovery. Verify clients split across instances and recovery from subscriber interruption.

At 100,000 fans, measure outbound bandwidth, socket memory, slow-consumer queues and simultaneous replay demand first. Share serialized events, cache recent replay ranges, stagger reconnects and separate the single match writer from multiple broadcast hubs. Generate commentary once per delivery regardless of audience. These are capacity hypotheses pending measurement.

## 8. Definition of done

Require a public URL, all M1–M7 acceptance evidence, exact contract tests, accessible Design C views, documented quota results, reproducible setup, focused Git history and the walkthrough rehearsal. Report unresolved gaps explicitly. Score weights are auth 10, feed 12, realtime 20, predictions 15, chat 10, AI 18 and engineering 15. The challenge lists up to 30 bonus points. Only working public features count.
