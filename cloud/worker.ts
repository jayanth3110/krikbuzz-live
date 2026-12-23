import { DurableObject } from "cloudflare:workers";
import { Hono } from "hono";
import { deliver, fresh, windowFor, type State } from "../server/score.ts";
type Env = {
  MATCH: DurableObjectNamespace<Match>;
  DB: D1Database;
  AI: Ai;
  PROBE_KEY: string;
  ENABLE_SAMPLES?: string;
};
const api = new Hono<{ Bindings: Env }>();
api.get("/api/health", (c) => c.json({ status: "ok" }));
api.get("/", (c) =>
  c.text(
    "Krikbuzz Live · Synthetic match feasibility test. See /probe for status.",
  ),
);
api.post("/sample", async (c) => {
  if (
    c.env.ENABLE_SAMPLES !== "true" ||
    !c.env.PROBE_KEY ||
    c.req.header("Authorization") !== "Bearer " + c.env.PROBE_KEY
  )
    return c.text("Forbidden", 403);
  const { prompt, limit } = await c.req.json<{
    prompt: string;
    limit: number;
  }>();
  if (
    typeof prompt !== "string" ||
    prompt.length > 1200 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 200
  )
    return c.text("Bad input", 400);
  try {
    const output = await c.env.AI.run(
      "@cf/ibm-granite/granite-4.0-h-micro" as any,
      {
        messages: [{ role: "user", content: prompt }],
        max_tokens: limit,
        temperature: 0,
      },
    );
    return c.json(output as any);
  } catch (e) {
    return c.json({ error: String(e).slice(0, 250) }, 502);
  }
});
for (const path of ["/api/matches", "/api/matches/demo/balls", "/ws", "/probe"])
  api.get(path, (c) => c.env.MATCH.getByName("demo").fetch(c.req.raw));
export default api;
export class Match extends DurableObject<Env> {
  state: State = fresh();
  due = 0;
  timer: number | null = null;
  stats = {
    mode: "timer-with-recovery",
    firstSeq: 0,
    recovered: 0,
    restarts: 0,
    start: 0,
    last: 0,
    maxGap: 0,
    late: 0,
    firstHourLate: 0,
    firstHourMax: 0,
    firstHourCount: 0,
    firstHourLast: 0,
  };
  finished() {
    return this.stats.start > 0 && Date.now() >= this.stats.start + 86400000;
  }
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const last = await env.DB.prepare(
        "SELECT body FROM balls ORDER BY seq DESC LIMIT 1",
      ).first<string>("body");
      if (last) {
        const b = JSON.parse(last);
        if (b.stats.mode === this.stats.mode) {
          this.stats = b.stats;
          this.stats.restarts++;
        }
        this.state = b.score;
        this.due = b.ts + 2500;
      }
      if (!this.finished()) await this.schedule();
    });
  }
  // The timer drives normal play. Only the durable alarm survives eviction.
  async schedule() {
    clearTimeout(this.timer);
    await this.ctx.storage.setAlarm(Math.max(this.due, Date.now()) + 200);
    this.timer = setTimeout(
      () => this.tick(false),
      Math.max(0, this.due - Date.now()),
    );
  }
  async alarm() {
    await this.tick(true);
  }
  async audit() {
    const key = "audit:" + this.stats.start;
    const cached = await this.ctx.storage.get<{
      rows: number;
      continuous: boolean;
    }>(key);
    if (cached) return cached;
    // The seq primary key excludes duplicates. Counting a bounded range also detects gaps.
    const rows = await this.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM balls WHERE seq BETWEEN ? AND ?",
    )
      .bind(this.stats.firstSeq, this.state.seq)
      .first<number>("n");
    if (rows === null) throw Error("Missing D1 count");
    const result = {
      rows,
      continuous: rows === this.state.seq - this.stats.firstSeq + 1,
    };
    await this.ctx.storage.put(key, result);
    return result;
  }
  async tick(recovery: boolean) {
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.finished()) {
        await this.audit();
        return;
      }
      if (Date.now() < this.due) return this.schedule();
      const b = deliver(this.state);
      this.due = b.ts + 2500;
      await this.schedule();
      b.line = b.batter + " · " + b.result;
      const stats = { ...this.stats };
      stats.start ||= b.ts;
      stats.firstSeq ||= b.seq;
      if (recovery) stats.recovered++;
      const gap = stats.last ? b.ts - stats.last : 0;
      stats.maxGap = Math.max(stats.maxGap, gap);
      if (gap > 3000) stats.late++;
      if (b.ts - stats.start < 3600000) {
        stats.firstHourCount++;
        stats.firstHourLast = b.ts;
        stats.firstHourLate = stats.late;
        stats.firstHourMax = stats.maxGap;
      }
      stats.last = b.ts;
      const raw = JSON.stringify({ ...b, stats });
      await this.env.DB.prepare("INSERT INTO balls VALUES (?,?,?)")
        .bind(b.seq, b.ts, raw)
        .run();
      this.stats = stats;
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
    if (u.pathname === "/probe") {
      const elapsed = Date.now() - this.stats.start;
      const finished = this.finished();
      const tail = this.stats.start + 86400000 - this.stats.last;
      const verdict = (failed: boolean, done: boolean) =>
        failed ? "failed" : done ? "passed" : "running";
      return Response.json(
        {
          ...this.stats,
          finished,
          audit: finished ? await this.audit() : null,
          firstHour: verdict(
            this.stats.firstHourLate > 0 ||
              (!!this.stats.start &&
                elapsed >= 3600000 &&
                this.stats.start + 3600000 - this.stats.firstHourLast > 3000),
            !!this.stats.start && elapsed >= 3600000,
          ),
          cadence: verdict(
            this.stats.late > 0 || (finished && tail > 3000),
            finished,
          ),
          seq: s.seq,
          due: this.due,
          now: Date.now(),
          connected: this.ctx.getWebSockets().length,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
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
    if (s.seq - Number(raw) > 1000)
      return new Response("Probe replay limited to latest 1000 balls", {
        status: 413,
      });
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
