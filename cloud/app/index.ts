import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { identity, currentUser, Identity } from "./auth.ts";
export { Identity };
import {
  deliver,
  teams,
  fresh,
  windowFor,
  type Ball,
} from "../../server/score.ts";
type Env = {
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
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const row = await env.DB.prepare(
        "SELECT body FROM balls WHERE match_id='demo' ORDER BY seq DESC LIMIT 1",
      ).first<string>("body");
      if (row) this.score = (JSON.parse(row) as Ball).score;
    });
  }
  async advance() {
    return this.ctx.blockConcurrencyWhile(async () => {
      const b = deliver(this.score);
      const db = this.env.DB;
      const writes = [];
      if (this.score.seq === 0 || this.score.ended) {
        if (!b.score.target)
          writes.push(
            db
              .prepare("INSERT INTO games VALUES ('demo',?,?)")
              .bind(b.score.game, JSON.stringify(teams)),
          );
        writes.push(
          db
            .prepare("INSERT INTO innings VALUES ('demo',?,?,?,?)")
            .bind(b.innings, b.score.game, b.score.team, b.score.target),
        );
      }
      const body = JSON.stringify(b);
      writes.push(
        db
          .prepare(
            "INSERT INTO balls(match_id,seq,innings,over_no,body,due_ms) VALUES ('demo',?,?,?,?,?)",
          )
          .bind(b.seq, b.innings, b.over, body, b.ts + 2500),
      );
      await db.batch(writes);
      this.score = b.score;
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(body);
        } catch {
          ws.close(1011);
        }
      }
      return b;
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
        JSON.stringify({ type: "ready", through: s.seq, fixture: true }),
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
