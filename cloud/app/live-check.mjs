import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { sign } from "hono/jwt";
import { deliver, fresh, windowFor, points } from "../../server/score.ts";
const base = "http://127.0.0.1:8897/api/matches/demo";
const path = process.env.STATE_DIR;
const key = readFileSync(path + "/session.env", "utf8")
  .trim()
  .split("=")[1];
const token = await sign(
  {
    iss: "krikbuzz-live",
    sub: "900",
    exp: Math.floor(Date.now() / 1000) + 600,
  },
  key,
  "HS256",
);
async function post(action, data = {}) {
  const r = await fetch(base + "/" + action, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  return { status: r.status, body: await r.json() };
}
const history = async () => (await (await fetch(base + "/balls")).json()).balls;
const checkpoint = path + "/saved.json";
if (process.argv.includes("--restart")) {
  const before = JSON.parse(readFileSync(checkpoint));
  await history();
  await wait(5200);
  const after = await history();
  assert.deepEqual(after.slice(0, before.length), before);
  assert(after.length > before.length);
  console.log(
    "Restart preserved",
    before.length,
    "balls and advanced to",
    after.length,
  );
} else {
  await history();
  const writes = await Promise.all([post("simulate"), post("simulate")]);
  assert.deepEqual(
    writes.map((r) => r.status),
    [200, 200],
  );
  const seq = writes.map((r) => r.body.seq).sort((a, b) => a - b);
  assert.equal(seq[1], seq[0] + 1);
  console.log("Concurrent admin writes", seq);
  const snapshot = await (await fetch(base + "/snapshot")).json();
  const target = { ...windowFor(snapshot.match), bucket: "6-10" };
  const picks = await Promise.all([
    post("predictions", target),
    post("predictions", target),
  ]);
  assert.deepEqual(picks.map((r) => r.status).sort(), [200, 409]);
  // No viewers, API traffic or admin calls during the timed segment.
  await wait(42500);
  let balls = await history();
  // An unusually high number of extras can prolong the chase.
  for (
    let i = 0;
    i < 10 &&
    (balls.at(-1).game === 1 || balls.at(-1).innings === target.innings);
    i++
  ) {
    await wait(5000);
    balls = await history();
  }
  let score = fresh();
  for (const b of balls) {
    score = deliver(score, b.result).score;
    assert.deepEqual(b.score, score);
  }
  const timed = balls.filter((b) => b.seq >= seq[1]);
  const gaps = timed.slice(1).map((b, i) => b.ts - timed[i].ts);
  assert(timed.length >= 17);
  assert(score.game > 1);
  assert(Math.min(...gaps) >= 2500);
  assert(Math.max(...gaps) <= 3000);
  const rows = await (
    await fetch(base + "/predictions", {
      headers: { Authorization: "Bearer " + token },
    })
  ).json();
  const pick = rows.find(
    (row) => row.innings === target.innings && row.over === target.over,
  );
  const over = balls.filter(
    (b) => b.innings === target.innings && b.over === target.over,
  );
  if (over.filter((b) => b.legal).length === 6) {
    assert.equal(
      pick.points,
      points(
        target.bucket,
        over.reduce((total, b) => total + b.runs, 0),
      ),
    );
  } else assert.equal(pick.result, "void");
  writeFileSync(checkpoint, JSON.stringify(balls));
  console.log(
    "Rebuilt",
    balls.length,
    "balls including game transition. Idle intervals",
    gaps.length,
    "min/max ms",
    Math.min(...gaps),
    Math.max(...gaps),
    "settlement",
    rows[0].result,
  );
}
