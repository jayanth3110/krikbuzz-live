import { load } from "../../server/model.ts";
import { options } from "./commentary.ts";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const origin = process.env.URL_BASE;
assert.equal(origin, "https://krikbuzz-live.krikbuzz-cloud.workers.dev");
const { balls } = await (
  await fetch(origin + "/api/matches/demo/balls?since=0")
).json();
const jobs = balls.filter((b) => b.seq <= Number(process.argv[2]) && !b.line);
assert(jobs.length <= 100);
const choose = await load();
assert(choose);
const statements = [];
for (const b of jobs) {
  const choices = options(b);
  const line = await choose(
    "Choose one concise cricket commentary line verbatim. " +
      choices.join(" OR "),
    choices,
  );
  assert(choices.includes(line) && Number.isSafeInteger(b.seq));
  statements.push(
    "UPDATE balls SET commentary='" +
      line.replaceAll("'", "''") +
      "',retry_ms=NULL WHERE match_id='demo' AND seq=" +
      b.seq +
      " AND commentary IS NULL AND attempts=3;",
  );
}
writeFileSync("../../.tools/lines12.sql", statements.join("\n"));
console.log("Validated local lines", jobs.length);
process.exit(0);
