import { expect, it } from "vitest";
import {
  fresh,
  deliver,
  metrics,
  type State,
  windowFor,
} from "../server/score.ts";
import { eligible } from "../cloud/app/clock.ts";
const play = (s: State, ...results: string[]) =>
  results.reduce((score, result) => deliver(score, result).score, s);
it("tracks illegal deliveries and swaps ends only on completed runs or legal over end", () => {
  const s = play(fresh(), "Wd", "Nb");
  expect(s).toMatchObject({ legal: 0, delivery: 2, overRuns: 2, a: 0 });
  expect(metrics(s)).toEqual({
    overs: "0.0",
    runRate: null,
    requiredRate: null,
  });
  const five = play(s, "1", "0", "0", "0", "0");
  const sixth = deliver(five, "1");
  expect(sixth).toMatchObject({
    batter: "Walker",
    number: 6,
    score: { a: 1, legal: 6, overRuns: 4 },
  });
  const wide = deliver(sixth.score, "Wd");
  expect(wide).toMatchObject({
    over: 2,
    number: 1,
    delivery: 9,
    batRuns: 0,
    extras: 1,
    score: { legal: 6, overRuns: 1, a: 1 },
  });
  expect(deliver(wide.score, "W").score.a).toBe(2);
});
it("records a last-ball tie, a defence and a chase on an extra", () => {
  const final = play(fresh(2, 30, 2), "1", ...Array(28).fill("0"));
  const tie = deliver(final, "W").score;
  expect(tie).toMatchObject({
    legal: 30,
    wickets: 1,
    ended: true,
    outcome: "tie",
  });
  expect(metrics(tie).requiredRate).toBeNull();
  expect(deliver(tie, "1").score).toMatchObject({
    game: 2,
    seq: 61,
    innings: 3,
    outcome: null,
  });
  expect(deliver({ ...final, target: 3 }, "0").score.outcome).toBe("AUS");
  expect(deliver(fresh(2, 30, 1), "Nb").score).toMatchObject({
    legal: 0,
    ended: true,
    outcome: "IND",
  });
  expect(play(fresh(2, 30, 3), ...Array(10).fill("W"))).toMatchObject({
    wickets: 10,
    outcome: "AUS",
  });
});
it("matches the chase fixture and opens the next innings on a fifth-over wide", () => {
  const s = { ...fresh(2, 50, 63), legal: 20, started: 4, runs: 48 };
  expect(metrics(s)).toEqual({ overs: "3.2", runRate: 14.4, requiredRate: 9 });
  expect(windowFor(play(s, "0", "0", "0", "0", "Wd"))).toEqual({
    innings: 3,
    over: 1,
  });
});
it("rejects early, stale and duplicate timer work", () => {
  expect(eligible(4, 500, 4, 500, 499)).toBe(false);
  expect(eligible(4, 500, 4, 500, 500)).toBe(true);
  expect(eligible(5, 3000, 4, 500, 5000)).toBe(false);
  expect(eligible(4, 1000, 4, 500, 5000)).toBe(false);
});

it("reconciles 1000 deliveries against independent innings totals", () => {
  let s = fresh();
  let seed = 124;
  const results = ["0", "1", "2", "3", "4", "6", "W", "Nb", "Wd"];
  let total = 0,
    wickets = 0,
    legal = 0,
    target = 0,
    innings = 1;
  for (let seq = 1; seq <= 1000; seq++) {
    seed = (seed * 16807) % 2147483647;
    const result = results[seed % results.length];
    const b = deliver(s, result);
    const extra = ["Wd", "Nb"].includes(result);
    if (!extra) legal++;
    if (result === "W") wickets++;
    total += extra ? 1 : parseInt(result, 10) || 0;
    const end =
      legal === 30 || wickets === 10 || (target > 0 && total >= target);
    expect(b.score).toMatchObject({
      seq,
      innings,
      target,
      legal,
      wickets,
      runs: total,
      ended: end,
    });
    expect(b.batter).toBeTruthy();
    expect(b.nonStriker).not.toBe(b.batter);
    if (end) {
      target = innings % 2 ? total + 1 : 0;
      total = wickets = legal = 0;
      innings++;
    }
    s = b.score;
  }
  expect(innings).toBeGreaterThan(20);
});
