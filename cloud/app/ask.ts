import { readBall } from "./ball-storage.ts";
import type { Moderator } from "./chat.ts";
import {
  parseQuestion,
  renderAnswer,
  refusal,
} from "../../server/questions.ts";
import { metrics } from "../../server/score.ts";

const meanings: Record<string, string> = {
  top: "highest scoring batter",
  score: "current score",
  wickets: "how many wickets lost",
  bowlers: "who took the wickets",
  last: "last over runs",
  rate: "current run rate",
  required: "required run rate",
  need: "how many runs do we need to win the chase",
};
async function classify(env: Moderator, question: string, label: string) {
  const prompt =
    "Match this question to a cricket statistic. Output exactly one keyword. " +
    label +
    " = " +
    meanings[label.split("_")[0]] +
    " for " +
    label.split("_")[1] +
    ". unknown = unrelated to cricket. Question: " +
    JSON.stringify(question) +
    "\nKeyword:";
  const options = [label, "unknown"];
  if (env.AI) {
    const result = (await env.AI.run(
      "@cf/ibm-granite/granite-4.0-h-micro" as any,
      {
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        max_tokens: 12,
      },
    )) as unknown as { choices: { message: { content: string } }[] };
    return result.choices[0].message.content.trim();
  }
  if (env.LOCAL_MODERATOR === "true") {
    const r = await fetch("http://127.0.0.1:8898/ask", {
      method: "POST",
      body: JSON.stringify({ prompt, options }),
    });
    if (r.ok) return r.text();
  }
  throw Error("Model unavailable");
}
export async function ask(
  env: Moderator & { DB: D1Database },
  question: string,
) {
  const query = parseQuestion(question);
  if (typeof query === "string") return { answer: query };
  const latest = await env.DB.prepare(
    "SELECT body FROM balls WHERE match_id=? ORDER BY seq DESC LIMIT 1",
  )
    .bind("demo")
    .first<string>("body");
  if (!latest) return { answer: "No deliveries yet." };
  const s = readBall(latest).score;
  const label = query.intent + "_" + query.scope;
  let matchedBy = "model";
  let timer: number | null = null;
  try {
    const selected = await Promise.race([
      classify(env, question, label),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Timeout")), 5000);
      }),
    ]);
    // Only exact, anchored grammar matches reach this point. No free-form answer is trusted.
    if (selected === "unknown") matchedBy = "pattern";
    else if (selected !== label) return { answer: refusal };
  } finally {
    clearTimeout(timer);
  }
  const { results } = await env.DB.prepare(
    "SELECT body FROM balls WHERE match_id=? AND seq>coalesce((SELECT final_seq FROM games WHERE match_id='demo' AND game=?),0) AND seq<=? ORDER BY seq",
  )
    .bind("demo", s.game - 1, s.seq)
    .all<{ body: string }>();
  const balls = results.map((r) => readBall(r.body));
  if (balls.at(-1)?.seq !== s.seq) return { answer: refusal };
  return {
    matchedBy,
    answer: renderAnswer(query, balls),
    seq: s.seq,
    game: s.game,
    context:
      s.team +
      " " +
      s.runs +
      "/" +
      s.wickets +
      " · " +
      metrics(s).overs +
      " overs",
  };
}
