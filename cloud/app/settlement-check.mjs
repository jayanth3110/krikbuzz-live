import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { deliveryWrites, rankingSQL } from "./scoring.ts";
import {
  fresh,
  deliver,
  points,
  buckets,
  windowFor,
} from "../../server/score.ts";
const db = new DatabaseSync(":memory:");
const folder = new URL("./migrations/", import.meta.url);
for (const file of readdirSync(folder).sort())
  db.exec(readFileSync(new URL(file, folder), "utf8"));
for (let i = 1; i <= 3; i++)
  db.prepare("INSERT INTO users VALUES(?,?,?,'disabled',0,'fan')").run(
    i,
    i + "@example.invalid",
    "Fan" + i,
  );
const adapter = {
  prepare(sql) {
    return {
      bind(...args) {
        const stmt = db.prepare(sql);
        return () =>
          sql.includes("?1")
            ? stmt.run(Object.fromEntries(args.map((v, i) => [i + 1, v])))
            : stmt.run(...args);
      },
    };
  },
};
let s = fresh();
function play(result) {
  const b = deliver(s, result);
  const { writes, settlementIndex } = deliveryWrites(adapter, s, b);
  for (const write of writes) write();
  if (settlementIndex >= 0) assert.equal(writes[settlementIndex]().changes, 0);
  s = b.score;
}
function submit(innings, over) {
  buckets.forEach((bucket, i) =>
    db
      .prepare(
        "INSERT INTO predictions(match_id,innings,over_no,user_id,bucket,accepted_ms) VALUES('demo',?,?,?,?,0)",
      )
      .run(innings, over, i + 1, bucket),
  );
}
for (const [i, total] of [5, 6, 10, 11].entries()) {
  submit(1, i + 1);
  play("Wd");
  assert.equal(windowFor(s).over, i + 2);
  for (const r of [
    "4",
    ...{ 5: ["0", "0"], 6: ["1", "0"], 10: ["4", "1"], 11: ["4", "2"] }[total],
    "0",
    "0",
    "0",
  ])
    play(r);
  const rows = db
    .prepare(
      "SELECT points,actual_runs FROM predictions WHERE over_no=? ORDER BY user_id",
    )
    .all(i + 1);
  assert.deepEqual(
    rows.map((r) => r.points),
    buckets.map((bucket) => points(bucket, total)),
  );
  assert(rows.every((r) => r.actual_runs === total));
}
for (let i = 0; i < 6; i++) play("0");
submit(2, 1);
submit(2, 2);
for (let i = 0; i < 5; i++) play("6");
play("2");
submit(2, 3);
play("Wd");
assert.equal(s.outcome, "IND");
assert.equal(
  db
    .prepare(
      "SELECT count(*) n FROM predictions WHERE result='void' AND points IS NULL",
    )
    .get().n,
  6,
);
db.exec(
  "DELETE FROM predictions; INSERT INTO predictions VALUES('demo',1,1,2,'0-5',0,'0-5',10,6,5),('demo',1,2,2,'0-5',0,'11+',0,20,11),('demo',1,1,3,'0-5',0,'0-5',10,6,5),('demo',1,2,1,'0-5',0,'0-5',10,12,5)",
);
assert.deepEqual(
  db
    .prepare(rankingSQL)
    .all()
    .map((r) => r.id),
  [2, 3, 1],
);
console.log(
  "Boundary totals, replay safety, early chase, voids and tie ordering passed",
);
