import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
const base = "http://127.0.0.1:8897/api/matches/demo";
const file = process.env.STATE_DIR + "/cursor";
const snapshot = async () => (await fetch(base + "/snapshot")).json();
const history = async (since) =>
  (await (await fetch(base + "/balls?since=" + since)).json()).balls;
async function until(condition, limit = 6000) {
  const deadline = Date.now() + limit;
  while (!condition()) {
    assert(Date.now() < deadline, "Timed out");
    await wait(20);
  }
}
async function join(since) {
  const ws = new WebSocket(
    "ws://127.0.0.1:8897/ws?matchId=demo&since=" + since,
  );
  const c = {
    ws,
    last: since,
    ready: false,
    rows: [],
    pongs: 0,
    latencies: new Map(),
  };
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === "ball") {
      assert.equal(msg.seq, ++c.last);
      c.rows.push(msg);
      if (c.ready) c.latencies.set(msg.seq, Date.now() - msg.ts);
    } else if (msg.type === "ready") {
      assert.equal(msg.through, c.last);
      c.ready = true;
    } else if (msg.type === "pong") {
      assert.equal(msg.through, c.last);
      c.pongs++;
    }
  });
  await until(() => c.ready);
  return c;
}
async function close(c) {
  const done = once(c.ws, "close");
  c.ws.close();
  await done;
}
async function compare(c, start) {
  const rows = await history(start);
  assert(rows.length > 0);
  assert.deepEqual(c.rows.slice(0, rows.length), rows);
}
if (process.argv.includes("--restart")) {
  const cursor = Number(readFileSync(file, "utf8"));
  await snapshot();
  await wait(5300);
  const c = await join(cursor);
  assert(c.last > cursor);
  await compare(c, cursor);
  const through = c.last;
  await until(() => c.last > through);
  console.log("Restart replay", cursor, through, "live", c.last);
  await close(c);
} else {
  const { match } = await snapshot();
  const clients = await Promise.all(
    Array.from({ length: 50 }, () => join(match.seq)),
  );
  const first = Math.max(...clients.map((c) => c.last));
  for (const c of clients) c.ws.send("ping");
  await until(() => clients.every((c) => c.pongs));
  await until(() => clients.every((c) => c.last >= first + 12), 36000);
  const times = clients
    .flatMap((c) =>
      Array.from({ length: 12 }, (_, i) => c.latencies.get(first + i + 1)),
    )
    .sort((a, b) => a - b);
  assert(times.every((n) => Number.isFinite(n) && n >= 0 && n < 1000));
  console.log(
    "50 clients",
    times.length,
    "live receipts, p95/max ms",
    times[569],
    times.at(-1),
  );
  const ten = clients.splice(0, 10);
  await Promise.all(ten.map(close));
  const cursor = Math.min(...ten.map((c) => c.last));
  await wait(30000);
  const rejoined = await Promise.all(ten.map((c) => join(c.last)));
  const through = Math.max(...rejoined.map((c) => c.last));
  assert(through > cursor);
  await until(() => rejoined.every((c) => c.last > through));
  for (const [i, c] of rejoined.entries()) await compare(c, ten[i].last);
  const loop = await join(50);
  assert(
    loop.rows.some((b) => b.game === 1) && loop.rows.some((b) => b.game === 2),
  );
  await compare(loop, 50);
  const empty = await join(loop.last);
  assert.equal(empty.rows.length, 0);
  console.log(
    "10 reconnects after 30s",
    cursor,
    through,
    "loop and empty replay passed",
  );
  writeFileSync(file, String(loop.last));
  await Promise.all([...clients, ...rejoined, loop, empty].map(close));
}
