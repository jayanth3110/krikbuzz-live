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
  type Ball,
} from "../../server/score.ts";
import { deliveryWrites } from "./scoring.ts";
import { eligible, interval } from "./clock.ts";
type Env = {
  FIXTURE?: string;
  SESSION_KEY: string;
  AUTH: DurableObjectNamespace<Identity>;
  DB: D1Database;
  MATCH: DurableObjectNamespace<MatchRoom>;
};
const app = new Hono<{ Bindings: Env }>();
app.route("/api/auth", identity);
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
  "/api/matches/demo/balls",
  "/ws",
]) {
  app.get(path, (c) => c.env.MATCH.getByName("demo").fetch(c.req.raw));
}
app.notFound((c) => c.json({ error: "Route unavailable" }, 404));
export default app;

export class MatchRoom extends DurableObject<Env> {
  private score = fresh();
  private due = 0;
  private timer: number | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const last = await env.DB.prepare(
        "SELECT body,due_ms FROM balls WHERE match_id='demo' ORDER BY seq DESC LIMIT 1",
      ).first<{ body: string; due_ms: number }>();
      if (last) {
        this.score = (JSON.parse(last.body) as Ball).score;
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
    await this.env.DB.batch(deliveryWrites(this.env.DB, this.score, b));
    this.score = b.score;
    this.due = b.ts + interval;
    const body = JSON.stringify(b);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(body);
      } catch {
        ws.close(1011);
      }
    }
    if (this.env.FIXTURE !== "true") await this.schedule();
    return b;
  }
  async picks(id: number) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const { results } = await this.env.DB.prepare(
        "SELECT innings,over_no AS [over],bucket,points,result FROM predictions WHERE match_id='demo' AND user_id=? ORDER BY innings DESC,over_no DESC",
      )
        .bind(id)
        .all<{
          innings: number;
          over: number;
          bucket: string;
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
  private async history(since: number, currentGame = false) {
    const { results } = await this.env.DB.prepare(
      "SELECT body,commentary FROM balls WHERE match_id='demo' AND seq>? AND seq<=? AND innings>=? ORDER BY seq",
    )
      .bind(since, this.score.seq, currentGame ? this.score.game * 2 - 1 : 1)
      .all<{ body: string; commentary: string | null }>();
    return results.map((row) => {
      const ball = JSON.parse(row.body) as Ball;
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
          prediction: windowFor(s),
        },
      ]);
    if (pathname.endsWith("/snapshot"))
      return Response.json({
        match: s,
        balls: await this.history(0, true),
        ranks: [],
        chat: [],
      });
    const value = q.get("since") ?? "0";
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value))
      return Response.json({ error: "Invalid cursor" }, { status: 400 });
    if (pathname.endsWith("/balls"))
      return Response.json({ balls: await this.history(+value) });
    if (q.get("matchId") !== "demo") return new Response(null, { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (+value > s.seq) server.close(1008, "Refresh snapshot");
    else {
      for (const ball of await this.history(+value))
        server.send(JSON.stringify(ball));
      server.send(
        JSON.stringify({
          type: "ready",
          through: s.seq,
          fixture: this.env.FIXTURE === "true",
        }),
      );
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws: WebSocket) {
    ws.close(1008, "Read only");
  }
  webSocketClose(ws: WebSocket) {
    ws.close(1000);
  }
}
