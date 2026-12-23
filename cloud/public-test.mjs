import WebSocket from "ws";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const base = process.env.URL_BASE;
async function clock() {
  let best;
  for (let i = 0; i < 8; i++) {
    const a = Date.now(),
      d = await (await fetch(base + "/probe")).json(),
      b = Date.now();
    if (!best || best.rtt > b - a)
      best = { rtt: b - a, offset: d.now - (a + b) / 2, seq: d.seq };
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
  ws.on("message", (buf) => {
    const b = JSON.parse(buf.toString());
    if (b.type === "ball") {
      assert.equal(b.seq, ++c.last);
      c.log.set(b.seq, Date.now() - b.ts);
    }
  });
  await once(ws, "open");
}
for (let i = 0; i < 50; i++) clients.push({ last: start.seq, log: new Map() });
await Promise.all(clients.map(join));
const first = (await clock()).seq;
console.log("all open", first);
await wait(600000);
const end = await clock();
await wait(1100);
const times = [];
for (const c of clients) {
  for (let n = first + 1; n <= end.seq; n++) {
    assert(c.log.has(n));
    times.push(c.log.get(n) + start.offset);
  }
}
times.sort((a, b) => a - b);
const bound =
  Math.max(start.rtt, end.rtt) / 2 + Math.abs(start.offset - end.offset);
console.log({
  balls: end.seq - first,
  receipts: times.length,
  p95: times[Math.floor(times.length * 0.95)],
  max: times.at(-1),
  uncertainty: bound,
  pass: times.length > 0 && times.at(-1) + bound < 1000,
});
const ten = clients.slice(0, 10);
await Promise.all(
  ten.map((c) => {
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
  assert(c.last > before.seq);
  assert(balls.filter((b) => b.seq <= c.last).every((b) => c.log.has(b.seq)));
}
console.log("10 replayed and continued", cursor, before.seq, ten[0].last);
clients.forEach((c) => c.ws.close());
if (!times.length || times.at(-1) + bound >= 1000) process.exitCode = 1;
