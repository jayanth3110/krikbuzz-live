import assert from "node:assert/strict";
import WebSocket from "ws";
import { once } from "node:events";
const base = process.env.URL_BASE || "http://127.0.0.1:3099";
const [s] = await (await fetch(base + "/api/matches")).json();
const since = Math.max(0, s.seq - 80);
const sockets = await Promise.all(
  Array.from({ length: 10 }, async () => {
    const ws = new WebSocket(
      base.replace("http", "ws") + "/ws?matchId=demo&since=" + since,
    );
    const seq: number[] = [];
    ws.on("message", (raw) => {
      const b = JSON.parse(String(raw));
      if (b.type === "ball") seq.push(b.seq);
    });
    await once(ws, "open");
    return { ws, seq };
  }),
);
await new Promise((r) => setTimeout(r, 5500));
const { balls } = await (
  await fetch(base + "/api/matches/demo/balls?since=" + since)
).json();
for (const { ws, seq } of sockets) {
  ws.close();
  assert(seq.length >= s.seq - since + 1);
  assert.deepEqual(
    seq,
    balls.slice(0, seq.length).map((b: any) => b.seq),
  );
}
console.log(
  "Ten concurrent catch-ups and live continuation passed",
  sockets[0].seq.length,
);
