import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { deliver, fresh, windowFor, type State } from "../server/score.ts";
type Env = { MATCH: DurableObjectNamespace<Match>; DB: D1Database };
const api = new Hono<{ Bindings: Env }>();
api.get("/api/health", (c) => c.json({ status: "ok" }));
for (const path of ["/api/matches", "/api/matches/demo/balls", "/ws", "/probe"])
  api.get(path, (c) => c.env.MATCH.getByName("demo").fetch(c.req.raw));
export default api;
export class Match extends DurableObject<Env> {
  state: State = fresh();
  due = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const last = await env.DB.prepare(
        "SELECT body FROM balls ORDER BY seq DESC LIMIT 1",
      ).first<string>("body");
      if (last) {
        const b = JSON.parse(last);
        this.state = b.score;
        this.due = b.ts + 2500;
      }
      if ((await ctx.storage.getAlarm()) === null)
        await ctx.storage.setAlarm(Math.max(this.due, Date.now() + 100));
    });
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (Date.now() < this.due) {
        await this.ctx.storage.setAlarm(this.due);
        return;
      }
      const b = deliver(this.state);
      this.due = b.ts + 2500;
      await this.ctx.storage.setAlarm(this.due);
      b.line = b.batter + " · " + b.result;
      const raw = JSON.stringify(b);
      await this.env.DB.prepare("INSERT INTO balls VALUES (?,?,?)")
        .bind(b.seq, b.ts, raw)
        .run();
      this.state = b.score;
      for (const ws of this.ctx.getWebSockets())
        try {
          ws.send(raw);
        } catch {
          ws.close(1011);
        }
    });
  }
  async fetch(request: Request) {
    const u = new URL(request.url),
      s = this.state;
    if (u.pathname === "/api/matches")
      return Response.json([
        { id: "demo", ...s, lastSeq: s.seq, prediction: windowFor(s) },
      ]);
    if (u.pathname === "/probe")
      return Response.json({
        seq: s.seq,
        due: this.due,
        now: Date.now(),
        connected: this.ctx.getWebSockets().length,
      });
    const raw = u.searchParams.get("since") ?? "0";
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(+raw))
      return new Response(null, { status: 400 });
    const socket = u.pathname === "/ws";
    if (
      socket &&
      (u.searchParams.get("matchId") !== "demo" ||
        request.headers.get("Upgrade") !== "websocket" ||
        +raw > s.seq)
    )
      return new Response(null, { status: 400 });
    const { results } = await this.env.DB.prepare(
      "SELECT body FROM balls WHERE seq>? AND seq<=? ORDER BY seq",
    )
      .bind(+raw, s.seq)
      .all<{ body: string }>();
    if (!socket)
      return Response.json({ balls: results.map((x) => JSON.parse(x.body)) });
    // Catch deliveries committed during history retrieval before switching to live.
    return this.ctx.blockConcurrencyWhile(async () => {
      const tail = await this.env.DB.prepare(
        "SELECT body FROM balls WHERE seq>? ORDER BY seq",
      )
        .bind(s.seq)
        .all<{ body: string }>();
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      for (const row of [...results, ...tail.results]) server.send(row.body);
      server.send(JSON.stringify({ type: "ready", through: this.state.seq }));
      return new Response(null, { status: 101, webSocket: client });
    });
  }
  webSocketClose(ws: WebSocket, code: number, reason: string) {
    ws.close(1000);
  }
  webSocketMessage(ws: WebSocket) {
    ws.close(1008, "Read only");
  }
}
