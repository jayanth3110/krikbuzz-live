import WebSocket from "ws";
import assert from "node:assert/strict";
const base = process.env.URL_BASE || "http://127.0.0.1:3099";
const first = (await (await fetch(base + "/api/matches")).json())[0].lastSeq;
const times: number[] = [],
  last: number[] = [],
  seen = new Map<number, number>();
let maxGap = 0,
  previous = 0;
const sockets = Array.from({ length: 50 }, (_, i) => {
  last[i] = first;
  const ws = new WebSocket(
    base.replace("http", "ws") + "/ws?matchId=demo&since=" + first,
  );
  ws.on("message", (raw) => {
    const b = JSON.parse(String(raw));
    if (b.type !== "ball") return;
    assert.equal(b.seq, ++last[i]);
    times.push(Date.now() - b.ts);
    if (i === 0) {
      if (previous) maxGap = Math.max(maxGap, b.ts - previous);
      previous = b.ts;
    }
    seen.set(b.seq, (seen.get(b.seq) || 0) + 1);
  });
  return ws;
});
setTimeout(
  () => {
    sockets.forEach((ws) => ws.close());
    times.sort((a, b) => a - b);
    console.log({
      clients: 50,
      first,
      last: last[0],
      deliveries: seen.size,
      receipts: times.length,
      p95: times[Math.floor(times.length * 0.95)],
      max: times.at(-1),
      maxGap,
    });
    assert(
      seen.size > 1 &&
        [...seen.values()].every((n) => n === 50) &&
        times.at(-1)! < 1000 &&
        maxGap <= 3000,
    );
  },
  Number(process.env.DURATION || 600000),
);
