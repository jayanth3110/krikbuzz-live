import fs from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { once } from "node:events";
const url = process.env.URL_BASE;
assert.equal(url, "https://krikbuzz-live.krikbuzz-cloud.workers.dev");
const match = "/matches/demo";
let checks = 0;
async function api(path, body, token, status = 200) {
  const r = await fetch(url + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (r.status !== status)
    throw Error(
      path +
        " HTTP " +
        r.status +
        " expected " +
        status +
        " " +
        (await r.text()).slice(0, 120).replace(/"token".*/, ""),
    );
  checks++;
  return r.json();
}
assert.deepEqual(await api("/health"), { status: "ok" });
const [s] = await api("/matches");
assert.equal(s.id, "demo");
console.log("Health and matches", s.seq);
const owner = await api(
  "/auth/login",
  JSON.parse(fs.readFileSync("../../.tools/owner.json")),
);
assert.equal(owner.user.role, "admin");
const email = "qa-" + crypto.randomUUID() + "@example.invalid",
  password = crypto.randomUUID();
const fan = await api("/auth/signup", { email, password, name: "Test fan" });
assert.equal(fan.user.role, "fan");
const { token } = await api("/auth/login", { email, password });
await api("/auth/signup", { email, password, name: "Duplicate" }, null, 409);
await api("/auth/login", { email, password: password + "x" }, null, 401);
await api(match + "/simulate", {}, null, 401);
await api(match + "/simulate", {}, token, 403);
const b = await api(match + "/simulate", {}, owner.token);
console.log("Auth, roles, admin delivery", b.seq);
const ws = new WebSocket(
  url.replace("https", "wss") + "/ws?matchId=demo&since=" + (b.seq - 1),
);
const events = [];
ws.on("message", (raw) => events.push(JSON.parse(raw.toString())));
await once(ws, "open");
await wait(600);
assert.equal(events[0].seq, b.seq);
assert(events.some((m) => m.type === "ready"));
const { balls } = await api(match + "/balls?since=" + (b.seq - 1));
assert.equal(balls[0].seq, b.seq);
await api(match + "/balls?since=-1", undefined, null, 400);
await api("/matches/unknown/balls", undefined, null, 404);
const pred = { ...(await api("/matches"))[0].prediction, bucket: "6-10" };
await api(match + "/predictions", pred, token);
await api(match + "/predictions", pred, token, 409);
assert(Array.isArray(await api(match + "/leaderboard")));
console.log("WSS, replay, predictions, duplicate and leaderboard passed");
await api(match + "/chat", { text: "You idiot" }, token, 422);
const chat = await api(match + "/chat", { text: "Great batting!" }, token);
await wait(500);
assert(events.some((m) => m.type === "chat" && m.message.id === chat.id));
console.log("Moderation 422 and real-time chat passed");
for (const question of [
  "Who is the top scorer?",
  "What is the score?",
  "Who will win?",
]) {
  const result = await api(match + "/ask", { question });
  assert(result.answer);
  console.log(question, result.answer, result.seq ?? "refusal");
}
const updates = await api(match + "/updates");
console.log(
  "Commentary lines in game",
  updates.commentary.length,
  "checks",
  checks,
);
ws.close();
