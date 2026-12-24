import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
const base = process.env.URL_BASE;
assert.equal(base, "https://krikbuzz-live.krikbuzz-cloud.workers.dev");
const match = "/matches/demo";
let token;
async function request(path, body) {
  return fetch(base + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
}
const chat = () => request(match + "/chat", { text: "You idiot" });
assert.equal((await chat()).status, 401);
const signup = await request("/auth/signup", {
  name: "Test fan",
  email: crypto.randomUUID() + "@example.invalid",
  password: crypto.randomUUID(),
});
assert(signup.ok);
token = (await signup.json()).token;
const responses = await Promise.all(Array.from({ length: 6 }, chat));
assert.deepEqual(
  responses.map((r) => r.status).sort(),
  [422, 422, 422, 422, 422, 429],
);
const retry = Number(
  responses.find((r) => r.status === 429).headers.get("retry-after"),
);
assert(retry > 0 && retry <= 10);
console.log("Guest 401, five blocked, sixth limited. Retry seconds", retry);
const [s] = await (await request("/matches")).json();
const picks = match + "/predictions";
assert.equal(
  (await request(picks, { innings: s.innings, over: 1, bucket: "0-5" })).status,
  409,
);
const pick = { ...s.prediction, bucket: "6-10" };
const race = await Promise.all([request(picks, pick), request(picks, pick)]);
assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
console.log("Closed over rejected. Concurrent picks 200, 409", pick);
await wait(11000);
assert.equal((await chat()).status, 422);
for (let i = 0; i < 12; i++) {
  const [p] = await (await request(picks)).json();
  if (p.points !== null && !p.void) {
    const { balls } = await (
      await request(match + "/balls?since=" + s.seq)
    ).json();
    const over = balls.filter(
      (b) => b.innings === pick.innings && b.over === pick.over,
    );
    assert(over.length);
    assert.equal(
      p.runs,
      over.reduce((n, b) => n + b.runs, 0),
    );
    assert.equal(p.points, p.runs >= 6 && p.runs <= 10 ? 10 : 3);
    console.log(
      "Chat limit cleared. Settled from",
      over.length,
      "deliveries",
      p.runs,
      "runs",
      p.points,
      "points",
    );
    process.exit(0);
  }
  if (p.void) throw Error("Innings ended before over started");
  await wait(4000);
}
throw Error("No settlement");
