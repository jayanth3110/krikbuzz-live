import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { options, validate, generate } from "./commentary.ts";
import { fresh, deliver } from "../../server/score.ts";
const a = deliver(fresh(), "W"),
  b = deliver(a.score, "Wd");
const good = "1|" + options(a)[0];
assert.equal(validate([a, b], good + "\n2|Walker hits a six.").size, 1);
assert.equal(validate([a], good + "\n" + good).size, 0);
assert.equal(validate([a], "1|Invented hits 9 at midwicket.").size, 0);
assert.equal((await generate({}, [a])).size, 0);
assert.equal(
  (await generate({ AI: { run: () => new Promise(() => {}) } }, [a], 25)).size,
  0,
);
const ws = new WebSocket("ws://127.0.0.1:8897/ws?matchId=demo&since=50");
const balls = [],
  lines = new Map();
ws.on("message", (buf) => {
  const m = JSON.parse(buf.toString());
  if (m.type === "ball") {
    assert.equal(m.seq, 51 + balls.length);
    balls.push(m);
  }
  if (m.type === "commentary") {
    assert(!lines.has(m.seq));
    assert(options(balls.find((b) => b.seq === m.seq)).includes(m.line));
    lines.set(m.seq, m.line);
  }
});
await wait(16400);
ws.close();
const gaps = balls.slice(1).map((b, i) => b.ts - balls[i].ts);
console.log(
  "Balls",
  balls.length,
  "validated updates",
  lines.size,
  "max gap",
  Math.max(...gaps),
);
assert(balls.length >= 6 && Math.max(...gaps) <= 3000);
const { balls: history } = await (
  await fetch("http://127.0.0.1:8897/api/matches/demo/balls?since=50")
).json();
if (process.env.FAULTS === "true") {
  assert.equal(lines.size, 0);
  assert(history.every((b) => !b.line));
  const [audit] = JSON.parse(
    execFileSync("../node_modules/.bin/wrangler", [
      "d1",
      "execute",
      "krikbuzz-live",
      "--local",
      "--config",
      "wrangler.json",
      "--persist-to",
      process.env.STATE_DIR,
      "--json",
      "--command",
      "SELECT seq,attempts,retry_ms FROM balls WHERE seq IN (51,52)",
    ]),
  );
  assert.equal(audit.results.length, 2);
  assert(
    audit.results.every((row) => row.attempts === 3 && row.retry_ms === null),
  );
  console.log(
    "Slow, malformed and unavailable responses exhausted exactly three attempts. No invalid updates.",
  );
} else {
  for (const b of history.slice(0, 6)) {
    assert(b.line);
    assert.equal(b.line, lines.get(b.seq));
  }
  console.log(
    "Persisted and replayed first six model lines. Invalid, missing and delayed responses rejected.",
  );
}
