// Offline SQLite capacity rehearsal. Exercise the same SQL and page layout as
// the demo, including late sequence numbers and post-commit commentary.
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { deliver, fresh } from "../../server/score.ts";
import { deliveryWrites } from "./scoring.ts";
import { ask } from "./ask.ts";
import { readBall, storeBall } from "./ball-storage.ts";
import { options } from "./commentary.ts";

const horizon = 37 * 34560;
function measure(legacy, lag, count = 100000) {
  const db = new DatabaseSync(":memory:");
  const folder = new URL("./migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort())
    db.exec(readFileSync(new URL(file, folder), "utf8"));
  const sqlCache = new Map();
  const adapter = {
    prepare(sql) {
      if (!sqlCache.has(sql)) sqlCache.set(sql, db.prepare(sql));
      const stmt = sqlCache.get(sql);
      return {
        bind(...args) {
          return () =>
            sql.includes("?1")
              ? stmt.run(Object.fromEntries(args.map((v, i) => [i + 1, v])))
              : stmt.run(...args);
        },
      };
    },
  };
  const size = () =>
    db
      .prepare(
        "SELECT page_count*page_size AS bytes FROM pragma_page_count,pragma_page_size",
      )
      .get().bytes;
  const start = size();
  const update = db.prepare(
    "UPDATE balls SET attempts=1,commentary=?,retry_ms=NULL WHERE seq=?",
  );
  const pending = [];
  let s = fresh(40001, 1500000);
  const choices = ["0", "1", "2", "3", "4", "6", "W", "Wd", "Nb"];
  let seed = 37;
  db.exec("BEGIN");
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const b = deliver(s, choices[seed % choices.length]);
    b.ts = Date.UTC(2026, 11, 26) + i * 2500;
    // The first delivery starts a new game at the projected sequence width.
    const prior = i ? s : { ...s, ended: true };
    for (const write of deliveryWrites(adapter, prior, b, legacy).writes)
      write();
    const lines = options(b);
    pending.push([
      lines[0].length > lines[1].length ? lines[0] : lines[1],
      b.seq,
    ]);
    if (pending.length > lag) update.run(...pending.shift());
    s = b.score;
  }
  for (const p of pending) update.run(...p);
  db.exec("COMMIT");
  const last = db
    .prepare("SELECT body FROM balls ORDER BY seq DESC LIMIT 1")
    .get();
  assert.deepEqual(readBall(last.body).score, s);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) AS n FROM balls WHERE json_extract(body,'$.v')=1 AND commentary IS NOT NULL",
      )
      .get().n,
    legacy ? 0 : count,
  );
  const bytesPerDelivery = (size() - start) / count;
  db.close();
  console.log({
    legacy,
    lag,
    count,
    bytesPerDelivery,
    projectedMB: (45e6 + horizon * bytesPerDelivery) / 1e6,
  });
  if (!legacy) assert(45e6 + horizon * bytesPerDelivery < 450e6);
}
measure(true, 0);
measure(false, 0);
measure(false, 4);
measure(false, 40, process.argv.includes("--full") ? horizon : 100000);

// The first ball is a legacy row, the second uses the compact writer.
const a = deliver(fresh(), "4"),
  b = deliver(a.score, "Nb");
const body = storeBall(b);
const env = {
  DB: {
    prepare: () => ({
      bind: () => ({
        first: async () => body,
        all: async () => ({ results: [{ body: JSON.stringify(a) }, { body }] }),
      }),
    }),
  },
  AI: {
    run: async () => ({ choices: [{ message: { content: "score_current" } }] }),
  },
};
assert.match((await ask(env, "What is the score?")).answer, /5\/0/);
console.log("Mixed-format Ask check passed");
