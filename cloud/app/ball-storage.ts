import type { Ball } from "../../server/score.ts";

// D1 checks these five named fields against the row. Other values are stored
// positionally. Freeze the v1 order even if the simulator or rosters change.
function compact(b: Ball) {
  const s = b.score;
  return {
    v: 1 as const,
    matchId: b.matchId,
    seq: b.seq,
    innings: b.innings,
    over: b.over,
    score: { seq: s.seq },
    data: [
      b.ts,
      b.delivery,
      b.number,
      b.batter,
      b.nonStriker,
      b.bowler,
      b.result,
      s.target,
      s.runs,
      s.wickets,
      s.legal,
      s.a,
      s.b,
      s.overRuns,
      Number(s.ended),
      s.outcome,
    ] as const,
  };
}

type Stored = ReturnType<typeof compact>;

function expand(row: Stored): Ball {
  const { matchId, seq, innings, over, data } = row;
  if (row.v !== 1 || row.score.seq !== seq || data.length !== 16)
    throw Error("Invalid delivery storage version or shape");
  const [
    ts,
    delivery,
    number,
    batter,
    nonStriker,
    bowler,
    result,
    target,
    total,
    wickets,
    legalCount,
    a,
    b,
    overRuns,
    endFlag,
    outcome,
  ] = data;
  // These relationships are part of v1. No simulator, roster lookup or prior
  // row is needed for random access. The write guard verifies every field.
  const game = Math.ceil(innings / 2);
  const team = innings % 2 ? "AUS" : "IND";
  const extraType = result === "Wd" || result === "Nb" ? result : null;
  const extras = Number(extraType !== null);
  const legal = !extras,
    wicket = result === "W";
  const batRuns = Number(result) || 0,
    runs = batRuns + extras;
  const ended = Boolean(endFlag);
  return {
    type: "ball",
    game,
    delivery,
    extraType,
    matchId,
    seq,
    innings,
    over,
    number,
    batter,
    nonStriker,
    bowler,
    runs,
    batRuns,
    extras,
    legal,
    wicket,
    result,
    score: {
      innings,
      seq,
      target,
      game,
      team,
      runs: total,
      wickets,
      legal: legalCount,
      a,
      b,
      started: over,
      ended,
      outcome,
      delivery,
      overRuns,
    },
    ts,
    line: "",
  };
}

export function readBall(body: string): Ball {
  const row: Stored | Ball = JSON.parse(body);
  return "v" in row ? expand(row) : row;
}

export function storeBall(ball: Ball): string {
  const row = compact(ball);
  // If the simulator adds a field or an invariant changes, preserve full JSON.
  const original = JSON.stringify(ball);
  return JSON.stringify(expand(row)) === original
    ? JSON.stringify(row)
    : original;
}
