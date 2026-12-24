import WebSocket from "ws";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const stamps = new Map(),
  raw = [];
const base = process.env.URL_BASE;
async function clock() {
  let best;
  for (let i = 0; i < 8; i++) {
    const a = Date.now(),
      [d] = await (await fetch(base + "/api/matches")).json(),
      b = Date.now();
    if (!best || best.rtt > b - a)
      best = { rtt: b - a, offset: d.serverTime - (a + b) / 2, seq: d.seq };
  }
  console.log("clock", best);
  return best;
}
const start = await clock();
const clients = [];
async function join(c) {
  const ws = new WebSocket(
    base.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + c.last,
  );
  c.ws = ws;
  c.ready = false;
  ws.on("error", (err) => {
    console.error("socket", clients.indexOf(c), err.message);
  });
  const heartbeat = setInterval(() => {
    if (ws.readyState === 1) ws.send("ping");
  }, 15000);
  ws.on("close", (code, reason) => {
    clearInterval(heartbeat);
    if (!c.expected)
      console.error(
        "unexpected close",
        Date.now(),
        clients.indexOf(c),
        code,
        reason.toString(),
        c.last,
      );
    c.expected = false;
  });
  ws.on("message", (buf) => {
    const b = JSON.parse(buf.toString());
    if (b.type === "ready") {
      assert.equal(c.last, b.through);
      c.ready = true;
    }
    if (b.type === "ball") {
      assert.equal(b.seq, ++c.last);
      const now = Date.now();
      if (c.ready) {
        assert(Number.isInteger(b.committedAt));
        stamps.set(b.seq, b);
        raw.push([clients.indexOf(c), b.seq, b.ts, b.committedAt, now]);
      }
      c.log.set(b.seq, now - (b.committedAt ?? b.ts));
    }
  });
  await once(ws, "open");
}
for (let i = 0; i < 50; i++) clients.push({ last: start.seq, log: new Map() });
await Promise.all(clients.map(join));
await wait(1000);
assert(clients.every((c) => c.ready));
const first = (await clock()).seq;
console.log("all open", first);
for (let i = 1; i <= 10; i++) {
  await wait(60000);
  console.log(
    i,
    "min",
    clients.filter((c) => c.ws.readyState === 1).length,
    "open",
    raw.length,
    "receipts",
  );
}
const end = await clock();
await wait(1100);
writeFileSync(
  "../../.tools/receipts12.json",
  JSON.stringify({ start, end, first, raw }),
);
const times = [];
for (const c of clients) {
  for (let n = first + 1; n <= end.seq; n++) {
    assert(
      c.log.has(n),
      "client " + clients.indexOf(c) + " missing " + n + " last " + c.last,
    );
    times.push(c.log.get(n) + start.offset);
  }
}
times.sort((a, b) => a - b);
const bound =
  Math.max(start.rtt, end.rtt) / 2 + Math.abs(start.offset - end.offset);
const series = [...stamps.values()]
  .filter((b) => b.seq > first && b.seq <= end.seq)
  .sort((a, b) => a.seq - b.seq);
assert.equal(series.length, end.seq - first);
const maxGap = Math.max(...series.slice(1).map((b, i) => b.ts - series[i].ts));
const games = new Set(series.map((b) => b.game)).size;
const generationMax = Math.max(
  ...raw
    .filter((r) => r[1] > first && r[1] <= end.seq)
    .map((r) => r[4] - r[2] + start.offset),
);
console.log({
  games,
  maxGap,
  generationMax,
  balls: end.seq - first,
  receipts: times.length,
  p95: times[Math.floor(times.length * 0.95)],
  max: times.at(-1),
  uncertainty: bound,
  pass:
    games >= 3 &&
    maxGap <= 3000 &&
    times.length > 0 &&
    times.at(-1) + bound < 1000,
});
const ten = clients.slice(0, 10);
await Promise.all(
  ten.map((c) => {
    c.expected = true;
    const closed = once(c.ws, "close");
    c.ws.close();
    return closed;
  }),
);
const cursor = Math.min(...ten.map((c) => c.last));
await wait(30000);
const before = await clock();
await Promise.all(ten.map(join));
await wait(6000);
const { balls } = await (
  await fetch(base + "/api/matches/demo/balls?since=" + cursor)
).json();
assert(before.seq > cursor);
assert(balls.length >= before.seq - cursor);
balls.forEach((b, i) => assert.equal(b.seq, cursor + i + 1));
for (const c of ten) {
  assert(c.ready && c.last > before.seq);
  assert(balls.filter((b) => b.seq <= c.last).every((b) => c.log.has(b.seq)));
}
console.log("10 replayed and continued", cursor, before.seq, ten[0].last);
clients.forEach((c) => {
  c.expected = true;
  c.ws.close();
});
if (games < 3 || maxGap > 3000 || !times.length || times.at(-1) + bound >= 1000)
  process.exitCode = 1;
