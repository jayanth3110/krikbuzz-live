# Krikbuzz Live architecture

The [public app](https://krikbuzz-live.krikbuzz-cloud.workers.dev/) serves one continuous match stream called `demo`. Each five-over game has its own scorecard. The delivery sequence continues across games. The [Worker entry point](cloud/app/index.ts) serves the React build and routes HTTP and WebSocket requests on one origin.

## Components

```mermaid
flowchart TD
  Fan["Browser · React and TypeScript"] <-->|HTTPS| API["Cloudflare Worker · Hono"]
  Fan --> Cache["Service worker assets and local score snapshot"]
  API -->|AUTH| Identity["Identity · signup and login"]
  API -->|MATCH| Room["MatchRoom · one writer for demo"]
  Room --> Clock["Timer and recovery alarm"]
  Clock -->|tick| Room
  Room -->|committed deliveries| Hub["WebSocket hub in MatchRoom"]
  Hub <-->|WSS · replay then live| Fan
  Room <-->|balls, picks, chat and ranks| DB[("D1")]
  Identity <--> DB
  API <-->|role checks, chat limits and questions| DB
  Room -->|after broadcast| Lines["Commentary job"]
  Lines -->|validated line| DB
  Lines -->|commentary event| Hub
  Lines <-->|choose wording| AI["Workers AI"]
  API <-->|question type and moderation| AI
```

The hub and commentary job run inside the match room. The diagram separates their responsibilities. The [earlier Fastify server](server/README.md) and [24-hour probe](cloud/README.md) run separately.

## Delivery and recovery

1. On startup the room reads the last committed score and deadline. A timer targets 2,500 ms per delivery. A recovery alarm follows 200 ms later. Under a concurrency lock, [eligible](cloud/app/clock.ts) checks the sequence, deadline and current time before scoring.
2. [deliver](server/score.ts) generates an outcome. Every delivery increments the sequence. Wides and no-balls add extras without advancing the legal count. The [D1 batch](cloud/app/scoring.ts) records the ball, snapshot, commentary work and any settlement together. Only a successful commit advances the room and triggers publication.
3. The [client](src/main.tsx) loads a snapshot or its saved score, then connects with the last applied sequence. The [hub](cloud/app/hub.ts) registers the socket before capturing the latest committed sequence. It reads history in pages of 128 (2,048 for more than 4,096 missed deliveries), queues newer deliveries, drains them in order, then sends `ready`. A client at 100 reconnecting at 105 receives 101–105 before a concurrent 106.
4. The browser ignores duplicates and reconnects on gaps. A full 64-delivery pending queue or an outbound buffer over 256 KiB causes the server to disconnect the slow socket. The browser refreshes chat, ranks and available commentary after replay. Offline mode shows a saved public score with its timestamp.

## Data model

The [ordered SQL migrations](cloud/app/migrations) define the final schema. Each table below lives in D1.

| Table | Key and relationships | Purpose |
| --- | --- | --- |
| `users` | ID, unique normalized email, one-admin index | Display name, Argon2id digest, role and signup time |
| `matches` | Match ID | Teams for the demo stream |
| `games` | Match ID + game number | Roster, outcome and final delivery sequence |
| `innings` | Match ID + innings number, belongs to a game | Batting team and chase target |
| `balls` | Integer sequence, references match and innings | Over, JSON delivery with score snapshot, next deadline, commentary and retry fields |
| `predictions` | Match ID + innings + over + user ID | Bucket, accepted time, result, actual runs, points and settlement sequence |
| `chat` | Message ID, references match and user | Approved text and creation time |
| `chat_attempts` | User ID and submission time, indexed per user | Rolling limit including rejected attempts |

[Ball storage](cloud/app/ball-storage.ts) accepts both the original delivery JSON and compact v1 records. The writer keeps timestamps, names, outcomes and score state, and omits repeated labels and derivable values. It verifies that the reconstructed JSON exactly matches the original before using the compact form. Otherwise it stores the original. Historical reads, restarts, commentary and Ask share the same decoder. D1 still commits each delivery and prediction settlement together. See the [capacity check](evidence/storage-capacity.md).

Predictions can target an upcoming innings before its row exists. The match room serializes picks with deliveries and checks the open window. The first delivery locks the over, even a wide. Six legal deliveries settle open picks using the total including extras. The exact bucket earns 10 points, its neighbour earns 3, the other earns 0. Open picks remaining when an innings ends are void. Rankings sum settled points across games.

## Required API

Replace `:id` or `<id>` with `demo`. Send JSON bodies and use `Authorization: Bearer <token>` for protected HTTP requests. The supplied Full Stack brief defines HTTP routes and WebSocket fields. It specifies no separate named agent tools.

| Method and path | Input | Result |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup` | `email`, `password`, `name` | `token`, `user` with fan role |
| `POST /api/auth/login` | `email`, `password` | `token`, `user` |
| `GET /api/matches` | Public | Array including `demo`, score, `lastSeq` and prediction window |
| `GET /api/matches/:id/balls?since=<seq>` | Public, nonnegative sequence | `{"balls":[...]}` strictly after the cursor in ascending order |
| `/ws?matchId=<id>&since=<seq>` | WebSocket upgrade | Every delivery has `"type":"ball"` and an increasing integer `seq` |
| `POST /api/matches/:id/predictions` | Fan or admin, `innings`, `over`, `bucket` in `0-5`, `6-10`, `11+` | Accepted pick or 409 for closed or duplicate entry |
| `GET /api/matches/:id/leaderboard` | Public | Ranked names and points |
| `POST /api/matches/:id/chat` | Fan or admin, `text` | Approved message, 422 for abuse, 429 for rate limit, 503 if moderation fails |
| `POST /api/matches/:id/ask` | Public, `question` | JSON with string `answer` or 503 if the service fails |
| `POST /api/matches/:id/simulate` | Admin only | One delivery through the same writer. Missing authentication gets 401 and a fan gets 403 |

Additional GET routes under `/api/matches/demo` are `/snapshot`, `/previous`, `/updates` and authenticated `/predictions`. The socket also carries `ready`, `pong`, `chat`, `leaderboard` and `commentary` messages.

## Trust boundaries and trade-offs

- **Access.** The [identity service](cloud/app/auth.ts) issues a one-hour signed token. Protected routes verify the token and read the current role from D1. The browser keeps the token in memory. Public signup cannot assign admin rights.
- **AI.** [Ask](cloud/app/ask.ts) fixes the game and sequence before classification. An exact supported pattern can handle an unknown classification. [Server code](server/questions.ts) calculates answers from bounded history and refuses unsupported questions. Restricting vocabulary limits coverage while keeping statistics reproducible.
- **Latency.** [Commentary](cloud/app/commentary.ts) selects between two factual lines after publication. Invalid or slow responses use a validated cached choice after a 1.7-second budget. Jobs older than five seconds can use the cache directly. [Chat](cloud/app/chat.ts) reserves one of five attempts in ten seconds before moderation and withholds messages if classification fails.
- **Scale and cost.** One writer simplifies ordering. A global integer delivery key saves an additional index write but assumes one stream. Multiple matches would need a key and cursor strategy per match. At much larger audiences, measure outbound queues and replay reads before separating broadcast workers from the writer. [Public measurements](evidence/step-12.md) cover 50 clients on one network. Daily free quotas and growing D1 history remain limits.
