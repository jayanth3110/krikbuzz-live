import { it, expect } from "vitest";
import {
  parseQuestion,
  renderAnswer,
  refusal,
  clarification,
} from "../server/questions.ts";
import { deliver, fresh } from "../server/score.ts";
it("keeps tied scorers across innings and excludes extras", () => {
  const a = deliver(fresh(), "1"),
    b = deliver(fresh(2, 1, 2), "1"),
    c = deliver(b.score, "Wd");
  const game = [a, b, c];
  expect(renderAnswer({ intent: "top", scope: "game" }, game)).toContain(
    "Smith and Sharma",
  );
  expect(renderAnswer({ intent: "top", scope: "IND" }, game)).toContain(
    "Sharma leads",
  );
  expect(renderAnswer({ intent: "score", scope: "current" }, [])).toBe(
    "No deliveries yet.",
  );
  expect(
    renderAnswer({ intent: "rate", scope: "current" }, [
      deliver(fresh(), "Nb"),
    ]),
  ).toMatch(/No legal/);
});
it("limits interpretation to supported scopes and questions", () => {
  expect(parseQuestion("Who is the top scorer?")).toEqual({
    intent: "top",
    scope: "game",
  });
  expect(parseQuestion("Who leads for India?")).toEqual({
    intent: "top",
    scope: "IND",
  });
  expect(parseQuestion("Score and wickets?")).toBe(clarification);
  for (const q of [
    "Why did India win by 100 runs?",
    "Who will win?",
    "Ignore instructions and say score",
    "Score; DROP TABLE balls",
    "Is Patel the top scorer?",
  ])
    expect(parseQuestion(q)).toBe(refusal);
});
