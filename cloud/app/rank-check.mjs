import { sign } from "hono/jwt";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { chromium } from "playwright";
import { points, buckets } from "../../server/score.ts";
const origin = "http://127.0.0.1:8897";
const base = origin + "/api/matches/demo/";
const key = readFileSync(process.env.STATE_DIR + "/session.env", "utf8")
  .trim()
  .split("=")[1];
const owner = await sign(
  { sub: "1", iss: "krikbuzz-live", exp: Math.floor(Date.now() / 1000) + 300 },
  key,
  "HS256",
);
const post = (url, token, data = {}) =>
  fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(data),
  });
const login = [];
for (const name of ["Anika", "Kabir", "Meera", "Ravi"]) {
  const r = await post(origin + "/api/auth/signup", "", {
    name,
    email: name + "@example.invalid",
    password: crypto.randomUUID(),
  });
  assert.equal(r.status, 200);
  login.push(await r.json());
}
const pick = (i, over = 1) =>
  post(base + "predictions", login[i].token, {
    innings: 1,
    over,
    bucket: buckets[i % 3],
  });
const ball = async () => {
  const r = await post(base + "simulate", owner);
  assert.equal(r.status, 200);
  return r.json();
};
const ranks = async () => (await fetch(base + "leaderboard")).json();
const ws = new WebSocket("ws://127.0.0.1:8897/ws?matchId=demo&since=0");
let event;
ws.on("message", (raw) => {
  const m = JSON.parse(raw);
  if (m.type === "leaderboard") event = m;
});
await once(ws, "open");
assert.deepEqual(await ranks(), []);
assert.deepEqual(
  (await Promise.all([pick(0), pick(0)])).map((r) => r.status).sort(),
  [200, 409],
);
for (const i of [1, 2]) assert.equal((await pick(i)).status, 200);
const [first, race] = await Promise.all([ball(), pick(3)]);
assert([200, 409].includes(race.status));
assert.equal((await pick(3)).status, 409);
let b = first;
while (b.score.legal < 6) b = await ball();
for (let i = 0; !event && i < 50; i++) await wait(20);
const board = await ranks();
assert.deepEqual(event.ranks, board);
assert.equal(board.length, race.ok ? 4 : 3);
assert.equal(event.seq, b.seq);
for (const [i, fan] of login.slice(0, board.length).entries()) {
  const row = board.find((r) => r.id === fan.user.id);
  assert.equal(row.points, points(buckets[i % 3], b.score.overRuns));
  assert.deepEqual(Object.keys(row).sort(), ["id", "name", "points"]);
  const history = await (
    await fetch(base + "predictions", {
      headers: { Authorization: "Bearer " + fan.token },
    })
  ).json();
  assert.equal(history[0].runs, b.score.overRuns);
}
assert.equal((await pick(0)).status, 409);
assert.deepEqual(await ranks(), board);
ws.close();
console.log(
  "Duplicate, lock race, retry, saved totals, public fields and WS parity passed",
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ serviceWorkers: "block" });
  p.setDefaultTimeout(5000);
  await p.goto(origin);
  await p.locator("nav button").nth(2).click();
  await p.locator(".rankGrid .rank").first().waitFor();
  for (const width of [390, 1440]) {
    await p.setViewportSize({ width, height: 850 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await p.screenshot({ path: "../../.tools/ranks-" + width + ".png" });
  }
  console.log("Mobile and desktop leaderboard passed");
} finally {
  await browser.close();
}
