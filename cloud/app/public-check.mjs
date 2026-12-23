import assert from "node:assert/strict";
import WebSocket from "ws";
const base = "https://krikbuzz-probe.krikbuzz-cloud.workers.dev";
const response = await fetch(base + "/api/health", { redirect: "error" });
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { status: "ok" });
const { seq, connected, maxGap, late, firstHour, cadence } = await (
  await fetch(base + "/probe")
).json();
console.log(new Date().toISOString(), base, "HTTPS 200", {
  seq,
  connected,
  maxGap,
  late,
  firstHour,
  cadence,
});
const ws = new WebSocket(
  base.replace("https", "wss") + "/ws?matchId=demo&since=" + (seq - 1),
);
const timer = setTimeout(() => {
  ws.terminate();
  throw Error("Missing replay");
}, 8000);
let replayed = false;
ws.on("upgrade", (res) => assert.equal(res.statusCode, 101));
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.type === "ball" && m.seq === seq) replayed = true;
  if (m.type === "ready") {
    assert(replayed && m.through >= seq);
    clearTimeout(timer);
    console.log("WSS 101 and replay through", m.through);
    ws.close();
  }
});
