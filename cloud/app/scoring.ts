import { interval } from "./clock.ts";
import { bucket, teams, type Ball, type State } from "../../server/score.ts";

// The D1 batch commits the snapshot, pending commentary and any settlement together.
export function deliveryWrites(db: D1Database, previous: State, b: Ball) {
  const writes: D1PreparedStatement[] = [];
  const s = b.score;
  if (!previous.seq || previous.ended) {
    if (!s.target)
      writes.push(
        db
          .prepare(
            "INSERT INTO games(match_id,game,roster) VALUES ('demo',?,?)",
          )
          .bind(s.game, JSON.stringify(teams)),
      );
    writes.push(
      db
        .prepare("INSERT INTO innings VALUES ('demo',?,?,?,?)")
        .bind(b.innings, s.game, s.team, s.target),
    );
  }
  writes.push(
    db
      .prepare(
        "INSERT INTO balls(match_id,seq,innings,over_no,body,due_ms,retry_ms) VALUES ('demo',?,?,?,?,?,?)",
      )
      .bind(b.seq, b.innings, b.over, JSON.stringify(b), b.ts + interval, b.ts),
  );
  if (b.legal && s.legal % 6 === 0) {
    const actual = bucket(s.overRuns);
    writes.push(
      db
        .prepare(
          `UPDATE predictions SET result=?1, settled_seq=?2,
   points=CASE WHEN bucket=?1 THEN 10 WHEN bucket='6-10' OR ?1='6-10' THEN 3 ELSE 0 END
   WHERE match_id='demo' AND innings=?3 AND over_no=?4 AND result IS NULL`,
        )
        .bind(actual, b.seq, b.innings, b.over),
    );
  }
  if (s.ended) {
    writes.push(
      db
        .prepare(
          "UPDATE predictions SET result='void', settled_seq=? WHERE match_id='demo' AND innings=? AND result IS NULL",
        )
        .bind(b.seq, b.innings),
    );
    if (s.outcome)
      writes.push(
        db
          .prepare(
            "UPDATE games SET outcome=?,final_seq=? WHERE match_id='demo' AND game=?",
          )
          .bind(s.outcome, b.seq, s.game),
      );
  }
  return writes;
}
