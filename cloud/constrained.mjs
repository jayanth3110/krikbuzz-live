import { endings, accepts } from "./phrases.mjs";
import { readFileSync, appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const key = JSON.parse(readFileSync("../.tools/probe-key.json")).PROBE_KEY;
const file = "../.tools/constrained.jsonl";
const balls = readFileSync("../.tools/ai-results.jsonl", "utf8")
  .trim()
  .split("\n")
  .map(JSON.parse)
  .filter((x) => x.kind === "commentary")
  .flatMap((x) => x.expected);
for (const input of balls.slice(
  Number(process.env.SKIP || 0),
  Number(process.argv[2] || 100),
)) {
  const [name, result] = input.split(" ");
  const lines = endings(result);
  const prompt =
    "Cricket: " +
    input +
    ". Choose one ending verbatim for " +
    name +
    ": " +
    lines.join(" OR ") +
    " Output only the ending.";
  const start = Date.now();
  const r = await fetch(process.env.URL_BASE + "/sample", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt, limit: 12 }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw Error(String(r.status));
  const data = await r.json();
  const output = data.choices[0].message.content.trim();
  const valid = accepts(input, output);
  appendFileSync(
    file,
    JSON.stringify({
      input,
      output,
      valid,
      units: data.usage.neurons,
      ms: Date.now() - start,
    }) + "\n",
  );
  await wait(900);
}
