import { it, expect } from "vitest";
import { fresh, deliver } from "../server/score.ts";
import { readBall, storeBall } from "../cloud/app/ball-storage.ts";

it("round-trips every field across games, extras, wickets and terminal outcomes", () => {
  const outcomes = new Set();
  for (const chase of ["0", "1", "W"]) {
    let score = fresh(40001, 1500000);
    for (const result of [
      ..."000000".repeat(5),
      ...chase.repeat(30),
      "Wd",
      "Nb",
      "2",
      "3",
      "4",
      "6",
    ]) {
      const b = deliver(score, result);
      const stored = storeBall(b);
      expect(JSON.parse(stored).v).toBe(1);
      expect(JSON.stringify(readBall(stored))).toBe(JSON.stringify(b));
      score = b.score;
      if (score.outcome) outcomes.add(score.outcome);
    }
  }
  expect(outcomes.has("tie")).toBe(true);
  expect(outcomes.has("IND")).toBe(true);
  // Defend a non-zero total.
  let s = deliver(fresh(), "6").score;
  for (const r of "W".repeat(20)) s = readBall(storeBall(deliver(s, r))).score;
  expect(s.outcome).toBe("AUS");
});

it("reads legacy records, preserves unexpected fields and rejects unknown formats", () => {
  const ball = deliver(fresh(), "1");
  expect(readBall(JSON.stringify(ball))).toEqual(ball);
  const future = { ...ball, line: "future line", newField: "kept" };
  expect(readBall(storeBall(future))).toEqual(future);
  const row = JSON.parse(storeBall(ball));
  expect(() => readBall(JSON.stringify({ ...row, v: 2 }))).toThrow();
  expect(() => readBall(JSON.stringify({ ...row, data: [] }))).toThrow();
});
