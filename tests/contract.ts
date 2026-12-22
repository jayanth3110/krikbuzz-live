import assert from "node:assert/strict";
import WebSocket from "ws";
import { once } from "node:events";
const url = process.env.URL_BASE || "http://127.0.0.1:3099";
const m = "/api/matches/demo";
let token = "";
async function api(path: string, body?: unknown, status = 200) {
  const r = await fetch(url + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  assert.equal(
    r.status,
    status,
    path + " " + (d.error || "unexpected response"),
  );
  return d;
}
assert.deepEqual(await api("/api/health"), { status: "ok" });
await api(m + "/simulate", {}, 401);
const info = {
  email: "test" + Date.now() + "@example.test",
  name: "Test fan",
  password: crypto.randomUUID(),
  role: "admin",
};
const u = await api("/api/auth/signup", info);
assert.equal(u.user.role, "fan");
await api("/api/auth/signup", info, 409);
token = (await api("/api/auth/login", info)).token;
await api(m + "/simulate", {}, 403);
const [s] = await api("/api/matches");
const pick = { ...s.prediction, bucket: "6-10" };
await api(m + "/predictions", pick);
await api(m + "/predictions", pick, 409);
await api(m + "/predictions", { ...pick, bucket: "12" }, 400);
assert(Array.isArray(await api(m + "/leaderboard")));
await api(m + "/chat", { text: "You are an idiot" }, 422);
for (const text of ["Great shot", "Hello", "Go India", "Nice game"])
  await api(m + "/chat", { text });
await api(m + "/chat", { text: "nice" }, 429);
for (const question of [
  "who is the top scorer?",
  "Last over?",
  "Who will win?",
]) {
  const a = await api(m + "/ask", { question });
  console.log(question, a.answer);
  assert(a.answer);
  if (question.startsWith("who")) assert(/runs/.test(a.answer));
  if (question.includes("will")) assert(/only answer/.test(a.answer));
}
const start = Math.max(0, s.lastSeq - 6);
const ws = new WebSocket(
  url.replace("http", "ws") + "/ws?matchId=demo&since=" + start,
);
const seq: number[] = [];
ws.on("message", (r) => {
  const b = JSON.parse(String(r));
  if (b.type === "ball") seq.push(b.seq);
});
await once(ws, "open");
await new Promise((r) => setTimeout(r, 3500));
ws.close();
const { balls } = await api(m + "/balls?since=" + start);
assert(seq.length >= s.lastSeq - start + 1);
assert.deepEqual(
  seq,
  balls.slice(0, seq.length).map((b: any) => b.seq),
);
assert(balls.every((b: any, i: number) => b.line && b.seq === start + i + 1));
console.log("Contract and catch-up passed", seq.length);
