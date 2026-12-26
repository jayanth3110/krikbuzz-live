import { readBall } from "./ball-storage.ts";
import { approvedLines } from "./line-cache.ts";
import type { Ball } from "../../server/score.ts";
import type { Moderator } from "./chat.ts";

type Job = { seq: number; body: string; attempts: number; retry_ms: number };
export function options(b: Ball) {
  const { batter: x, bowler: y } = b;
  if (b.wicket)
    return [
      x + " is out. Wicket for " + y + ".",
      x + " loses the wicket to " + y + ".",
    ];
  if (!b.legal) {
    const call = b.result === "Wd" ? "Wide" : "No-ball";
    return [
      y + " delivers a " + call.toLowerCase() + ".",
      y + " concedes a " + call.toLowerCase() + ".",
    ];
  }
  switch (b.batRuns) {
    case 0:
      return [x + " plays a dot ball.", x + " gets no runs."];
    case 1:
      return [x + " takes a single.", x + " adds one run."];
    case 4:
      return [x + " scores 4 runs.", x + " adds 4 runs."];
    case 6:
      return [x + " scores 6 runs.", x + " hits a six."];
    default:
      return [
        x + " adds " + b.batRuns + " runs.",
        x + " scores " + b.batRuns + " runs.",
      ];
  }
}
export function validate(balls: Ball[], output: string) {
  const valid = new Map<number, string>();
  const seen = new Set<number>();
  for (const row of output.trim().split(/\r?\n/)) {
    const match = /^(\d+)\|(.+)$/.exec(row.trim());
    if (!match) continue;
    const seq = Number(match[1]),
      ball = balls.find((b) => b.seq === seq);
    if (!ball) continue;
    if (seen.has(seq)) {
      valid.delete(seq);
      continue;
    }
    seen.add(seq);
    if (options(ball).includes(match[2])) valid.set(seq, match[2]);
  }
  return valid;
}
export async function generate(env: Moderator, balls: Ball[], timeout = 10000) {
  const choices = balls.map((b) =>
    options(b).map((line) => b.seq + "|" + line),
  );
  const prompt =
    "Cricket commentary. For each row output one alternative verbatim. Keep the ID. One line per row.\n" +
    choices.map((pair) => pair.join(" OR ")).join("\n");
  const controller = new AbortController();
  let timer: number | undefined;
  async function infer() {
    if (env.AI) {
      // Keep the sequence association on the server. Each independent request sees one delivery.
      const rows = await Promise.all(
        balls.map(async (b) => {
          const name = b.legal ? b.batter : b.bowler;
          const event = b.wicket
            ? "out"
            : b.result === "Wd"
              ? "wide"
              : b.result === "Nb"
                ? "no-ball"
                : b.batRuns + (b.batRuns === 1 ? " run" : " runs");
          const lines = options(b);
          const endings = lines.map((line) => line.slice(name.length + 1));
          try {
            const response = (await env.AI!.run(
              "@cf/ibm-granite/granite-4.0-h-micro" as any,
              {
                messages: [
                  {
                    role: "user",
                    content:
                      "Cricket: " +
                      name +
                      " " +
                      event +
                      ". Choose one ending verbatim for " +
                      name +
                      ": " +
                      endings.join(" OR ") +
                      " Output only the ending.",
                  },
                ],
                temperature: 0,
                max_tokens: 16,
              },
            )) as unknown as {
              choices: { message: { content: string } }[];
              usage?: { neurons: number };
            };
            const out = response.choices[0].message.content
              .trim()
              .toLowerCase();
            const i = lines.findIndex((line, j) =>
              [line, endings[j]].some((v) => v.toLowerCase() === out),
            );

            if (b.seq % 25 === 0)
              console.log("Sample commentary usage", response.usage?.neurons);
            return i < 0 ? "" : b.seq + "|" + lines[i];
          } catch (e) {
            console.warn(
              "Commentary provider failure",
              String(e).slice(0, 100),
            );
            return "";
          }
        }),
      );
      return rows.join("\n");
    }
    if (env.LOCAL_MODERATOR !== "true") throw Error("No model");
    const allowed =
      choices.length === 1
        ? choices[0]
        : choices[0].flatMap((a) => choices[1].map((b) => a + "\n" + b));
    const response = await fetch("http://127.0.0.1:8898/commentary", {
      method: "POST",
      body: JSON.stringify({ prompt, options: allowed }),
      signal: controller.signal,
    });
    if (!response.ok) throw Error("Model unavailable");
    return response.text();
  }
  try {
    const output = await Promise.race([
      infer(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(Error("Timeout"));
        }, timeout);
      }),
    ]);
    return validate(balls, output);
  } catch (e) {
    return new Map<number, string>();
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// A checkpoint can lag a completed write. The WHERE clause makes replay idempotent.
export class Commentary {
  private running = false;
  private cursor?: number;
  private timer: number | null = null;
  constructor(
    private env: Moderator & { DB: D1Database },
    private ctx: DurableObjectState,
    private publish: (event: unknown) => void,
  ) {}
  enqueue() {
    if (this.running || this.timer !== null) return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.running = true;
        this.ctx.waitUntil(
          this.drain()
            .catch(() => {
              this.cursor = undefined;
            })
            .finally(() => {
              this.running = false;
            }),
        );
      },
      this.env.AI ? 200 : 2600,
    );
  }
  private async drain() {
    const db = this.env.DB;
    this.cursor ??= (await this.ctx.storage.get<number>("linesThroughV4")) ?? 0;
    for (let batch = 0; batch < 4; batch++) {
      const { results: jobs }: { results: Job[] } = await db
        .prepare(
          "SELECT seq,body,attempts,retry_ms FROM balls WHERE match_id='demo' AND seq>? AND commentary IS NULL AND retry_ms IS NOT NULL ORDER BY seq LIMIT ?",
        )
        .bind(this.cursor, this.env.AI ? 1 : 2)
        .all<Job>();
      if (!jobs.length) return;
      const due = jobs
        .filter((j) => j.retry_ms <= Date.now())
        .slice(0, this.env.AI ? 1 : 2);
      if (!due.length) return;
      const balls: Ball[] = due.map((j) => readBall(j.body));
      const stale = this.env.AI && Date.now() - balls[0].ts > 5000;
      const lines = stale
        ? new Map<number, string>()
        : await generate(this.env, balls, this.env.AI ? 1700 : 4500);
      if (this.env.AI)
        for (const ball of balls) {
          const choices = options(ball);
          const cached = approvedLines[choices[0]];
          if (!lines.has(ball.seq) && choices.includes(cached))
            lines.set(ball.seq, cached);
        }
      const changes = await db.batch(
        due.map((j) =>
          db
            .prepare(
              "UPDATE balls SET attempts=attempts+1,commentary=?,retry_ms=? WHERE match_id='demo' AND seq=? AND commentary IS NULL AND attempts=?",
            )
            .bind(
              lines.get(j.seq) ?? null,
              lines.has(j.seq) || j.attempts >= 2 ? null : Date.now() + 2500,
              j.seq,
              j.attempts,
            ),
        ),
      );
      for (const [i, j] of due.entries()) {
        if (changes[i].meta.changes && lines.has(j.seq))
          this.publish({
            type: "commentary",
            seq: j.seq,
            line: lines.get(j.seq),
          });
      }
      if (
        due.length !== jobs.length ||
        due.some((j) => !lines.has(j.seq) && j.attempts < 2)
      ) {
        this.running = false;
        if (!this.env.AI) this.enqueue();
        return;
      }
      this.cursor = jobs.at(-1)!.seq;
      await this.ctx.storage.put("linesThroughV4", this.cursor);
      if (!stale && jobs.length === 1) return;
    }
  }
}
