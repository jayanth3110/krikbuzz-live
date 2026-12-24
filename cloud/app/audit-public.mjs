import assert from "node:assert/strict";
import { options } from "./commentary.ts";
import { approvedLines } from "./line-cache.ts";
const url = process.env.URL_BASE + "/api/matches/demo";
const { balls } = await (await fetch(url + "/balls?since=0")).json();
const through = Number(process.argv[2] || balls.at(-1).seq - 2);
assert(through > 0 && through <= balls.length);
let runs = 0,
  wickets = 0,
  legal = 0,
  innings = 0,
  missing = [];
for (const [i, b] of balls.slice(0, through).entries()) {
  assert.equal(b.seq, i + 1);
  if (innings !== b.innings) {
    assert.equal(b.innings, ++innings);
    runs = wickets = legal = 0;
  }
  const extra = ["Wd", "Nb"].includes(b.result);
  runs += extra ? 1 : Number(b.result) || 0;
  wickets += Number(b.result === "W");
  legal += Number(!extra);
  assert.deepEqual(
    [b.score.runs, b.score.wickets, b.score.legal],
    [runs, wickets, legal],
  );
  const choices = options(b);
  assert(choices.includes(approvedLines[choices[0]]));
  if (!b.line) missing.push(b.seq);
  else assert(choices.includes(b.line), "ungrounded line " + b.seq);
}
console.log({
  through,
  innings,
  missing: missing.length,
  firstMissing: missing.slice(0, 5),
});
assert.equal(missing.length, 0);
