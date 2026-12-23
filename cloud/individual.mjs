import { readFileSync, appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const key = JSON.parse(readFileSync("../.tools/probe-key.json")).PROBE_KEY;
const file = "../.tools/individual.jsonl";
for (const { expected } of readFileSync("../.tools/ai-results.jsonl", "utf8")
  .trim()
  .split("\n")
  .map(JSON.parse)
  .filter((x) => x.kind === "commentary")) {
  for (const input of expected) {
    const prompt =
      "Write one natural cricket commentary sentence under 9 words. No extra facts. " +
      input;
    const start = Date.now();
    const r = await fetch(process.env.URL_BASE + "/sample", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt, limit: 20 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error(String(r.status));
    const data = await r.json();
    appendFileSync(
      file,
      JSON.stringify({
        input,
        output: data.choices[0].message.content,
        units: data.usage.neurons,
        ms: Date.now() - start,
      }) + "\n",
    );
    await wait(650);
  }
}
