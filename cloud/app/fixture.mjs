import { deliver, fresh, teams } from "../../server/score.ts";
import assert from "node:assert/strict";
const sql = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'";
console.log("INSERT INTO games(match_id,game,roster) VALUES ('demo',1," + sql(teams) + ");");
console.log(
  "INSERT INTO innings VALUES ('demo',1,1,'AUS',0),('demo',2,1,'IND',63);",
);
let state = fresh();
for (const result of [
  "4",
  ...Array(29).fill("2"),
  ..."46W2241W642223422200".split(""),
]) {
  const b = deliver(state, result);
  b.ts = 1700000000000 + b.seq * 2500;
  b.line = b.batter + " · " + result;
  state = b.score;
  console.log(
    "INSERT INTO balls(match_id,seq,innings,over_no,body,due_ms,commentary) VALUES ('demo'," +
      [b.seq, b.innings, b.over, sql(b), b.ts + 2500, "'" + b.line + "'"].join(
        ",",
      ) +
      ");",
  );
}
assert.deepEqual(
  [state.seq, state.runs, state.wickets, state.legal, state.target],
  [50, 48, 2, 20, 63],
);
