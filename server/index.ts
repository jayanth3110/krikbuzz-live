import Fastify from "fastify";
import jwt from "@fastify/jwt";
import files from "@fastify/static";
import { PGlite } from "@electric-sql/pglite";
import { WebSocketServer, WebSocket } from "ws";
import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  fresh,
  windowFor,
  deliver,
  buckets,
  points,
  type Ball,
  type State,
} from "./score.ts";
import { answer, moderate, lines, type Choose } from "./ai.ts";
import { load } from "./model.ts";

const app = Fastify({ bodyLimit: 4096 });
await app.register(jwt, {
  secret: process.env.JWT_SECRET || randomBytes(48).toString("hex"),
});
if (existsSync("dist")) await app.register(files, { root: resolve("dist") });
app.addHook("onSend", async (req, reply, payload) => {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Referrer-Policy", "no-referrer");
  reply.header(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  );
  if (req.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
  return payload;
});
const db = await PGlite.create(process.env.DB_PATH || "./data");
await db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
await db.query(
  "insert into matches values ('demo',$1) on conflict do nothing",
  [fresh()],
);
const rows = async (sql: string, args: unknown[] = []) =>
  (await db.query<any>(sql, args)).rows;
await db.exec(
  "CREATE INDEX IF NOT EXISTS pending_jobs ON jobs(seq) WHERE source IS NULL",
);
const state = async (): Promise<State> =>
  (await rows("select state from matches where id='demo'"))[0].state;
const history = async (
  since: number,
  until: number = 2147483647,
): Promise<Ball[]> =>
  (
    await rows("select body from balls where seq>$1 and seq<=$2 order by seq", [
      since,
      until,
    ])
  ).map((r) => r.body);
const ranks = () =>
  rows(
    "select u.id,u.name,sum(points)::int as points from picks p join users u on u.id=p.uid where points is not null group by u.id order by points desc,max(innings*10+ov),u.id",
  );
const chat = () =>
  rows(
    "select c.id,u.name,c.body as text,c.ts::float8 as ts from chat c join users u on u.id=c.uid order by c.id desc limit 50",
  );
const gameBalls = async (s: State) =>
  (
    await rows(
      "select body from balls where innings between $1 and $2 and seq<=$3 order by seq",
      [s.game * 2 - 1, s.innings, s.seq],
    )
  ).map((r) => r.body as Ball);
const root = "/api/matches/demo";
const fail = (statusCode: number, message: string) =>
  Object.assign(Error(message), { statusCode });
app.setErrorHandler((e: any, _, reply) => {
  const code = e.statusCode || 500;
  if (code === 500) console.error(e.message);
  reply.code(code).send({ error: code === 500 ? "Server error" : e.message });
});
function str(v: unknown, max = 200) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw fail(400, "Invalid input");
  return v.trim();
}
function hash(password: string, salt: string) {
  return new Promise<Buffer>((ok, no) =>
    argon2(
      "argon2id",
      {
        message: password,
        nonce: Buffer.from(salt, "hex"),
        parallelism: 1,
        tagLength: 32,
        memory: 19456,
        passes: 2,
      },
      (e, b) => (e ? no(e) : ok(b)),
    ),
  );
}
async function user(req: any) {
  try {
    const { id } = await req.jwtVerify();
    const [u] = await rows("select id,name,role from users where id=$1", [id]);
    if (u) return u;
  } catch {}
  throw fail(401, "Sign in required");
}
const limits = new Map<string, number[]>();
function limit(key: string, max: number) {
  const now = Date.now(),
    a = (limits.get(key) || []).filter((n) => now - n < 60000);
  if (a.length >= max) throw fail(429, "Try again in a minute");
  limits.set(key, [...a, now]);
}
for (const action of ["signup", "login"])
  app.post("/api/auth/" + action, async (req: any) => {
    limit("auth" + req.ip, 30);
    const body = req.body || {},
      email = str(body.email, 254).toLowerCase(),
      password = body.password;
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof password !== "string" ||
      !password.trim() ||
      password.length > 256
    )
      throw fail(400, "Invalid email or password");
    if (action === "signup") {
      const name = str(body.name, 40),
        salt = randomBytes(16).toString("hex");
      if (password.length < 8) throw fail(400, "Use at least 8 characters");
      const digest = await hash(password, salt);
      if (
        !(
          await rows(
            "insert into users(email,name,hash) values($1,$2,$3) on conflict do nothing returning id",
            [email, name, salt + ":" + digest.toString("hex")],
          )
        ).length
      )
        throw fail(409, "Email already registered");
    }
    const [u] = await rows("select * from users where email=$1", [email]);
    const [salt, digest] = u?.hash.split(":") || [
      "0".repeat(32),
      "0".repeat(64),
    ];
    if (
      !timingSafeEqual(
        await hash(password, salt),
        Buffer.from(digest, "hex"),
      ) ||
      !u
    )
      throw fail(401, "Invalid credentials");
    const { id, name, role } = u;
    return {
      token: app.jwt.sign({ id }, { expiresIn: "8h" }),
      user: { id, name, email, role },
    };
  });
app.get("/api/health", async () => ({ status: "ok" }));
const match = (s: State) => ({
  ...s,
  id: "demo",
  lastSeq: s.seq,
  over: s.started,
  prediction: windowFor(s),
});
app.get("/api/matches", async () => [match(await state())]);
function cursor(v: unknown) {
  if (v === undefined || v === null) return 0;
  if (!/^\d+$/.test(String(v)) || Number(v) > 2147483647)
    throw fail(400, "Invalid sequence");
  return Number(v);
}
app.get(root + "/balls", async (req: any) => ({
  balls: await history(cursor(req.query.since)),
}));
app.get(root + "/snapshot", async () => {
  const s = await state();
  return {
    match: match(s),
    balls: await gameBalls(s),
    chat: (await chat()).reverse(),
    ranks: await ranks(),
  };
});
app.get(root + "/leaderboard", ranks);
app.get(root + "/previous", async () => {
  const s = await state();
  return {
    balls:
      s.game > 1
        ? await gameBalls({ ...s, game: s.game - 1, innings: s.game * 2 - 2 })
        : [],
  };
});
app.get(root + "/chat", async () => (await chat()).reverse());
app.get(root + "/predictions", async (req) =>
  rows(
    "select innings,ov as over,bucket,points,void from picks where uid=$1 order by innings desc,ov desc limit 50",
    [(await user(req)).id],
  ),
);
app.post(root + "/predictions", async (req: any) => {
  const u = await user(req),
    { innings, over, bucket } = req.body || {};
  if (
    !buckets.includes(bucket) ||
    !Number.isInteger(innings) ||
    !Number.isInteger(over)
  )
    throw fail(400, "Invalid prediction");
  return db.transaction(async (tx) => {
    const s = (await tx.query<any>("select state from matches for update"))
      .rows[0].state;
    const w = windowFor(s);
    if (innings !== w.innings || over !== w.over)
      throw fail(409, "Prediction closed");
    if (
      !(
        await tx.query(
          "insert into picks(uid,innings,ov,bucket) values($1,$2,$3,$4) on conflict do nothing returning uid",
          [u.id, innings, over, bucket],
        )
      ).rows.length
    )
      throw fail(409, "Already predicted");
    return { innings, over, bucket };
  });
});
let choose: Choose;
app.post(root + "/ask", async (req: any) => {
  limit("ask" + req.ip, 20);
  const q = str(req.body?.question, 300);
  return { answer: await answer(q, await gameBalls(await state()), choose) };
});
app.post(root + "/chat", async (req: any) => {
  const u = await user(req),
    text = str(req.body?.text);
  await db.transaction(async (tx) => {
    const now = Date.now();
    await tx.query("delete from attempts where ts<=$1", [now - 10000]);
    const a = (
      await tx.query<any>("select ts from attempts where uid=$1 order by ts", [
        u.id,
      ])
    ).rows;
    if (a.length >= 5)
      throw fail(
        429,
        "Retry in " + Math.ceil((Number(a[0].ts) + 10000 - now) / 1000) + "s",
      );
    await tx.query("insert into attempts values($1,$2)", [u.id, now]);
  });
  const safe = await moderate(text, choose).catch(() => {
    throw fail(503, "Moderator unavailable. Retry shortly.");
  });
  if (!safe) throw fail(422, "Please keep chat respectful");
  const ts = Date.now(),
    [r] = await rows(
      "insert into chat(uid,body,ts) values($1,$2,$3) returning id",
      [u.id, text, ts],
    );
  const message = { ...r, text, name: u.name, ts };
  broadcast({ type: "chat", message });
  return message;
});
const hub = new WebSocketServer({
  server: app.server,
  path: "/ws",
  maxPayload: 1024,
});
const pending = new Map<WebSocket, any[]>();
function send(ws: WebSocket, msg: any) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4e6) return ws.close(1013);
  ws.send(JSON.stringify(msg));
}
function broadcast(m: any) {
  for (const ws of hub.clients) {
    const buffer = pending.get(ws);
    if (buffer) buffer.push(m);
    else send(ws, m);
  }
}
hub.on("connection", async (ws, req) => {
  const params = new URL(req.url!, "http://localhost").searchParams;
  const queue: any[] = [];
  pending.set(ws, queue);
  ws.on("error", () => ws.terminate());
  try {
    const since = cursor(params.get("since")),
      h = (await state()).seq;
    if (params.get("matchId") !== "demo" || since > h) return ws.close(1008);
    let last = since;
    while (last < h && ws.readyState === 1) {
      const page = await history(last, Math.min(last + 250, h));
      for (const b of page) {
        send(ws, b);
        last = b.seq;
      }
      while (ws.bufferedAmount > 1e6 && ws.readyState === 1)
        await new Promise((r) => setTimeout(r, 20));
    }
    for (const m of queue) if (m.type !== "ball" || m.seq > h) send(ws, m);
    send(ws, { type: "ready", through: h });
  } catch {
    ws.close(1008);
  } finally {
    pending.delete(ws);
  }
});
const missed = new WeakSet<WebSocket>();
hub.on("connection", (ws) => ws.on("pong", () => missed.delete(ws)));
setInterval(() => {
  for (const ws of hub.clients) {
    if (missed.has(ws)) ws.terminate();
    else {
      missed.add(ws);
      ws.ping();
    }
  }
}, 20000);
async function tick() {
  const b = await db.transaction(async (tx) => {
    const old = (await tx.query<any>("select state from matches for update"))
      .rows[0].state;
    const b = deliver(old),
      s = b.score;
    b.line = lines(b)[0];
    await tx.query("insert into balls values($1,$2,$3,$4)", [
      b.seq,
      b.innings,
      b.over,
      b,
    ]);
    await tx.query("update matches set state=$1", [s]);
    await tx.query("insert into jobs(seq) values($1)", [b.seq]);
    if (b.legal && s.legal % 6 === 0) {
      const sum = (
        await tx.query<any>(
          "select sum((body->>'runs')::int) as total from balls where innings=$1 and ov=$2",
          [s.innings, b.over],
        )
      ).rows[0].total;
      for (const bucket of buckets)
        await tx.query(
          "update picks set points=$1 where innings=$2 and ov=$3 and bucket=$4 and points is null",
          [points(bucket, Number(sum)), s.innings, b.over, bucket],
        );
    }
    if (s.ended)
      await tx.query(
        "update picks set void=true where innings=$1 and points is null",
        [s.innings],
      );
    return b;
  });
  broadcast(b);
  if (b.score.ended || (b.legal && b.score.legal % 6 === 0))
    broadcast({ type: "leaderboard", ranks: await ranks() });
  return b;
}
async function worker() {
  if (!choose) return;
  const [job] = await rows(
    "select body from jobs join balls using(seq) where source is null order by seq limit 1",
  );
  if (!job) return;
  const b: Ball = job.body,
    options = lines(b);
  const line = await choose(
    "Write one cricket commentary line using only this delivery. Batter " +
      b.batter +
      ", bowler " +
      b.bowler +
      ", result " +
      b.result +
      ".",
    options,
  );
  if (!options.includes(line)) throw Error("Invalid model response");
  await db.transaction(async (tx) => {
    await tx.query("update balls set body=$1 where seq=$2", [
      { ...b, line },
      b.seq,
    ]);
    await tx.query("update jobs set source='local' where seq=$1", [b.seq]);
  });
  broadcast({ type: "commentary", seq: b.seq, line });
}
app.post(root + "/simulate", async (req) => {
  if ((await user(req)).role !== "admin") throw fail(403, "Admin only");
  return tick();
});
await app.listen({
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "127.0.0.1",
});
console.log(process.pid, "Krikbuzz ready", app.server.address());
const clock = setInterval(() => tick().catch(console.error), 2500);
async function shutdown() {
  clearInterval(clock);
  for (const ws of hub.clients) ws.close(1001);
  await app.close();
  await db.close();
  process.exit();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
load()
  .then(async (model) => {
    choose = model;
    if (!model) return;
    console.log("Local AI ready");
    for (;;) {
      await worker().catch(console.error);
      await new Promise((r) => setTimeout(r, 300));
    }
  })
  .catch(console.error);
