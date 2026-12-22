import { expect, it } from "vitest";
import { fresh, deliver, points, windowFor, buckets } from "../server/score.ts";
import { answer } from "../server/ai.ts";
it("locks on the first illegal delivery, never consumes a legal ball", () => {
  let s = fresh();
  for (const result of ["Wd", "Nb"]) {
    s = deliver(s, result).score;
    expect(s.legal).toBe(0);
    expect(windowFor(s)).toEqual({ innings: 1, over: 2 });
  }
  expect(s.runs).toBe(2);
  for (let i = 0; i < 6; i++) s = deliver(s, "1").score;
  expect(windowFor(s).over).toBe(2);
  expect(s.a).toBe(1);
  expect(windowFor(deliver(s, "Wd").score).over).toBe(3);
});
it("resets innings, retains sequence and finishes early on a wide", () => {
  let s = fresh();
  for (let i = 0; i < 30; i++) s = deliver(s, "0").score;
  expect(s.ended).toBe(true);
  s = deliver(s, "Wd").score;
  expect(s).toMatchObject({ ended: true, target: 1, innings: 2 });
  expect(deliver(s, "4").score).toMatchObject({ game: 2, seq: 32, runs: 4 });
});
it("all out on ten wickets", () => {
  let s = fresh();
  for (let i = 0; i < 10; i++) s = deliver(s, "W").score;
  expect(s.ended).toBe(true);
});
it("scores every adjacent and exact combination", () => {
  expect([5, 6, 10, 11].map((n) => buckets.map((b) => points(b, n)))).toEqual([
    [10, 3, 0],
    [3, 10, 3],
    [3, 10, 3],
    [0, 3, 10],
  ]);
});
it("ties and refusals use stored facts", async () => {
  const a = deliver(fresh(), "1"),
    b = deliver(a.score, "1");
  expect(await answer("Top scorer?", [a, b], undefined)).toContain(
    "Smith and Walker",
  );
  expect(await answer("Who will win?", [a, b], undefined)).toContain(
    "only answer",
  );
});
