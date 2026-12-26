import { readBall } from "./ball-storage.ts";
import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { identity, currentUser, Identity } from "./auth.ts";
export { Identity };
import {
  deliver,
  metrics,
  buckets,
  fresh,
  windowFor,
} from "../../server/score.ts";
import { ask } from "./ask.ts";
import { Commentary } from "./commentary.ts";
import { Hub } from "./hub.ts";
import { deliveryWrites, rankingSQL } from "./scoring.ts";
import { eligible, interval } from "./clock.ts";
import { approved, messageText, reserve, type Moderator } from "./chat.ts";
import { bodyLimit } from "hono/body-limit";
type Env = Moderator & {
  FIXTURE?: string;
  LEGACY_WRITES?: string;
  SESSION_KEY: string;
  AUTH: DurableObjectNamespace<Identity>;
  DB: D1Database;
  MATCH: DurableObjectNamespace<MatchRoom>;
};
const app = new Hono<{ Bindings: Env }>();
app.route("/api/auth", identity);
app.post(
  "/api/matches/demo/ask",
  bodyLimit({
    maxSize: 4096,
    onError: (c) => c.json({ error: "Question too long" }, 413),
  }),
  async (c) => {
    const body = await c.req.json<{ question: unknown }>().catch(() => null);
    const q = body?.question;
    if (typeof q !== "string" || !q.trim() || q.length > 300)
      return c.json({ error: "Enter a question up to 300 characters." }, 400);
    try {
      return c.json(await ask(c.env, q.trim()));
    } catch {
      return c.json({ error: "Krik AI is unavailable. Please retry." }, 503);
    }
  },
);
app.post(
  "/api/matches/demo/chat",
  bodyLimit({
    maxSize: 4096,
    onError: (c) => c.json({ error: "Message too large" }, 413),
  }),
  async (c) => {
    const user = await currentUser(c.env, c.req.header("Authorization"));
    if (!user) return c.json({ error: "Sign in required" }, 401);
    const input = await c.req.json<{ text: unknown }>().catch(() => null);
    const text = messageText(input?.text);
    if (!text)
      return c.json({ error: "Enter 1–200 plain text characters." }, 400);
    const retryAfter = await reserve(c.env.DB, user.id);
    if (retryAfter) {
      c.header("Retry-After", String(retryAfter));
      return c.json({ error: "Chat limit reached", retryAfter }, 429);
    }
    try {
      if (!(await approved(c.env, text)))
        return c.json(
          { error: "Keep it respectful. Edit your message and try again." },
          422,
        );
    } catch {
      return c.json(
        { error: "Moderation unavailable. Try again shortly." },
        503,
      );
    }
    return c.json(
      await c.env.MATCH.getByName("demo").postChat(user.id, user.name, text),
    );
  },
);
app.post("/api/matches/demo/simulate", async (c) => {
  const user = await currentUser(c.env, c.req.header("Authorization"));
  if (!user) return c.json({ error: "Sign in required" }, 401);
  if (user.role !== "admin") return c.json({ error: "Admin required" }, 403);
  return c.json(await c.env.MATCH.getByName("demo").advance());
});
app.on(["GET", "POST"], "/api/matches/demo/predictions", async (c) => {
  const user = await currentUser(c.env, c.req.header("Authorization"));
  if (!user) return c.json({ error: "Sign in required" }, 401);
  const room = c.env.MATCH.getByName("demo");
  if (c.req.method === "GET") return c.json(await room.picks(user.id));
  const input = await c.req
    .json<{ innings: number; over: number; bucket: string }>()
    .catch(() => null);
  if (
    !input ||
    !Number.isSafeInteger(input.innings) ||
    input.innings < 1 ||
    !Number.isInteger(input.over) ||
    input.over < 1 ||
    input.over > 5 ||
    !buckets.includes(input.bucket)
  )
    return c.json({ error: "Invalid prediction" }, 400);
  const row = await room.predict(
    user.id,
    input.innings,
    input.over,
    input.bucket,
  );
  return row
    ? c.json(row)
    : c.json({ error: "Over closed or already predicted" }, 409);
});
app.get("/api/health", (c) => c.json({ status: "ok" }));
for (const path of [
  "/api/matches",
  "/api/matches/demo/snapshot",
  "/api/matches/demo/previous",
  "/api/matches/demo/balls",
  "/api/matches/demo/updates",
  "/api/matches/demo/leaderboard",
  "/ws",
]) {
  app.get(path, (c) => c.env.MATCH.getByName("demo").fetch(c.req.raw));
}
app.notFound((c) => c.json({ error: "Route unavailable" }, 404));
export default app;

export class MatchRoom extends DurableObject<Env> {
  private score = fresh();
  private hub = new Hub(
    () => this.score.seq,
    (after, through) => this.frames(after, through),
    this.env.FIXTURE === "true",
  );
  private commentary = new Commentary(this.env, this.ctx, (event) =>
    this.hub.broadcast(event),
  );
  private due = 0;
  private timer: number | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const last = await env.DB.prepare(
        "SELECT body,due_ms FROM balls WHERE match_id='demo' ORDER BY seq DESC LIMIT 1",
      ).first<{ body: string; due_ms: number }>();
      if (last) {
        this.score = readBall(last.body).score;
        this.due = last.due_ms;
        if (this.score.overRuns === undefined) {
          // Upgrade snapshots from before the current-over accumulator.
          const totals = await env.DB.prepare(
            "SELECT count(*) AS delivery,sum(CASE WHEN over_no=? THEN json_extract(body,'$.runs') ELSE 0 END) AS overRuns FROM balls WHERE match_id='demo' AND innings=?",
          )
            .bind(this.score.started, this.score.innings)
            .first<{ delivery: number; overRuns: number }>();
          Object.assign(this.score, totals);
        }
      }
      // Recover commits that preceded a reset but never reached individual sockets.
      for (const ws of ctx.getWebSockets()) {
        const cursor = ws.deserializeAttachment();
        if (Number.isSafeInteger(cursor))
          ctx.waitUntil(this.hub.join(ws, cursor));
        else ws.close(1012, "Reconnect");
      }
      if (env.FIXTURE !== "true") await this.schedule();
    });
  }
  private async schedule() {
    clearTimeout(this.timer);
    const seq = this.score.seq,
      due = this.due;
    await this.ctx.storage.setAlarm(Math.max(Date.now(), due) + 200);
    this.timer = setTimeout(
      () => this.tick(seq, due),
      Math.max(0, due - Date.now()),
    );
  }
  async alarm() {
    if (this.env.FIXTURE !== "true") await this.tick(this.score.seq, this.due);
  }
  private async tick(seq: number, due: number) {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (eligible(this.score.seq, this.due, seq, due, Date.now()))
        await this.commitBall();
      else if (this.score.seq === seq) await this.schedule();
    });
  }
  async advance() {
    return this.ctx.blockConcurrencyWhile(() => this.commitBall());
  }
  private async commitBall() {
    const b = deliver(this.score);
    const { writes, settlementIndex } = deliveryWrites(
      this.env.DB,
      this.score,
      b,
      this.env.LEGACY_WRITES === "true",
    );
    const results = await this.env.DB.batch(writes);
    this.score = b.score;
    this.due = b.ts + interval;
    this.hub.publish({
      seq: b.seq,
      body: JSON.stringify({ ...b, committedAt: Date.now() }),
    });
    if (this.env.AI || this.env.LOCAL_MODERATOR === "true")
      this.commentary.enqueue();
    if (this.env.FIXTURE !== "true") await this.schedule();
    if (settlementIndex >= 0 && results[settlementIndex].meta.changes) {
      const { results: ranks } = await this.env.DB.prepare(rankingSQL).all();
      this.hub.broadcast({ type: "leaderboard", seq: b.seq, ranks });
    }
    return b;
  }
  async postChat(userId: number, name: string, text: string) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const ts = Date.now();
      const row = await this.env.DB.prepare(
        "INSERT INTO chat(match_id,user_id,body,created_ms) VALUES ('demo',?,?,?) RETURNING id",
      )
        .bind(userId, text, ts)
        .first<{ id: number }>();
      if (!row) throw Error("Chat insert failed");
      const message = { id: row.id, userId, name, text, ts };
      this.hub.broadcast({ type: "chat", message });
      return message;
    });
  }
  async picks(id: number) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const { results } = await this.env.DB.prepare(
        "SELECT innings,over_no AS [over],bucket,points,result,actual_runs AS runs FROM predictions WHERE match_id='demo' AND user_id=? ORDER BY innings DESC,over_no DESC",
      )
        .bind(id)
        .all<{
          innings: number;
          over: number;
          bucket: string;
          runs: number | null;
          points: number | null;
          result: string | null;
        }>();
      return results.map((p) => ({ ...p, void: p.result === "void" }));
    });
  }
  async predict(id: number, innings: number, over: number, bucket: string) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const target = windowFor(this.score);
      if (
        target.innings !== innings ||
        target.over !== over ||
        !buckets.includes(bucket)
      )
        return null;
      const result = await this.env.DB.prepare(
        "INSERT INTO predictions(match_id,innings,over_no,user_id,bucket,accepted_ms) VALUES ('demo',?,?,?,?,?) ON CONFLICT DO NOTHING",
      )
        .bind(innings, over, id, bucket, Date.now())
        .run();
      return result.meta.changes ? { innings, over, bucket } : null;
    });
  }
  private async *frames(since: number, through: number) {
    // 1.4M deliveries fit in 684 D1 reads at 2,048 per page. Keep short
    // reconnects small and avoid a separate query for each ball.
    const pageSize = through - since > 4096 ? 2048 : 128;
    while (since < through) {
      const page = await this.history(
        since,
        0,
        Math.min(through, since + pageSize),
      );
      if (!page.length) throw Error("Missing committed history");
      for (const b of page) {
        if (b.seq !== since + 1) throw Error("Noncontiguous history");
        since = b.seq;
        yield { seq: b.seq, body: JSON.stringify(b) };
      }
    }
  }
  private streamHistory(since: number, through: number) {
    const frames = this.frames(since, through);
    const encode = new TextEncoder();
    let first = true;
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encode.encode('{"balls":['));
        },
        async pull(controller) {
          const item = await frames.next();
          if (item.done) {
            controller.enqueue(encode.encode("]}"));
            controller.close();
            return;
          }
          controller.enqueue(
            encode.encode((first ? "" : ",") + item.value.body),
          );
          first = false;
        },
        async cancel() {
          await frames.return(undefined);
        },
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }
  private async history(since: number, game = 0, through = this.score.seq) {
    if (game > 1)
      since = Math.max(
        since,
        (await this.env.DB.prepare(
          "SELECT final_seq FROM games WHERE match_id='demo' AND game=?",
        )
          .bind(game - 1)
          .first<number>("final_seq")) ?? 0,
      );
    const { results } = await this.env.DB.prepare(
      "SELECT body,commentary FROM balls WHERE match_id='demo' AND seq>? AND seq<=? AND innings BETWEEN ? AND ? ORDER BY seq",
    )
      .bind(
        since,
        through,
        game ? game * 2 - 1 : 1,
        game ? game * 2 : this.score.innings,
      )
      .all<{ body: string; commentary: string | null }>();
    return results.map((row) => {
      const ball = readBall(row.body);
      ball.line = row.commentary ?? "";
      return ball;
    });
  }
  async fetch(request: Request) {
    const { pathname, searchParams: q } = new URL(request.url);
    const s = this.score;
    if (pathname === "/api/matches")
      return Response.json([
        {
          id: "demo",
          teams: ["AUS", "IND"],
          ...s,
          ...metrics(s),
          lastSeq: s.seq,
          serverTime: Date.now(),
          prediction: windowFor(s),
        },
      ]);
    if (pathname.endsWith("/previous"))
      return Response.json({
        balls: s.game > 1 ? await this.history(0, s.game - 1) : [],
      });
    if (pathname.endsWith("/snapshot"))
      return Response.json({
        match: s,
        balls: await this.history(0, s.game),
        ranks: [],
        chat: [],
      });
    if (pathname.endsWith("/leaderboard"))
      return Response.json(
        (await this.env.DB.prepare(rankingSQL).all()).results,
        { headers: { "Cache-Control": "no-store" } },
      );
    if (pathname.endsWith("/updates")) {
      const db = this.env.DB;
      const [chat, ranks, commentary] = await db.batch([
        db.prepare(
          "SELECT c.id,c.user_id AS userId,u.name,c.body AS text,c.created_ms AS ts FROM chat c JOIN users u ON u.id=c.user_id WHERE match_id='demo' ORDER BY c.id DESC LIMIT 50",
        ),
        db.prepare(rankingSQL),
        db
          .prepare(
            "SELECT seq,commentary AS line FROM balls WHERE match_id='demo' AND seq>coalesce((SELECT final_seq FROM games WHERE match_id='demo' AND game=?),0) AND commentary IS NOT NULL AND seq<=? ORDER BY seq",
          )
          .bind(s.game - 1, s.seq),
      ]);
      return Response.json(
        {
          chat: chat.results.reverse(),
          ranks: ranks.results,
          seq: s.seq,
          commentary: commentary.results,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const value = q.get("since") ?? "0";
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value))
      return Response.json({ error: "Invalid cursor" }, { status: 400 });
    if (pathname.endsWith("/balls")) return this.streamHistory(+value, s.seq);
    if (q.get("matchId") !== "demo") return new Response(null, { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.ctx.waitUntil(this.hub.join(server, +value));
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") this.hub.ping(ws);
    else {
      this.hub.remove(ws);
      ws.close(1008, "Read only");
    }
  }
  webSocketError(ws: WebSocket) {
    this.hub.remove(ws);
  }
  webSocketClose(ws: WebSocket) {
    this.hub.remove(ws);
    ws.close(1000);
  }
}
