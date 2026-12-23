import { accepts } from "./phrases.mjs";
import { readFileSync } from "node:fs";
function read(file) {
  return readFileSync("../.tools/" + file + ".jsonl", "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
}
let total = 0;
for (const file of [
  "ai-results",
  "classified",
  "intent",
  "brief",
  "individual",
  "constrained",
]) {
  const rows = read(file);
  if (file === "constrained")
    for (const r of rows) r.valid = accepts(r.input, r.output);
  for (const kind of new Set(rows.map((r) => r.kind || "commentary"))) {
    const items = rows.filter((r) => (r.kind || "commentary") === kind);
    const units = items.reduce(
      (s, r) => s + (r.units ?? r.data.usage.neurons),
      0,
    );
    total += units;
    const n = items.reduce(
      (s, r) => s + (Array.isArray(r.expected) ? r.expected.length : 1),
      0,
    );
    const ms = items.map((r) => r.ms).sort((a, b) => a - b);
    const accepted = items.filter(
      (r) =>
        r.valid ??
        (r.data?.choices[0].message.content
          .trim()
          .toLowerCase()
          .replace(/[.!]$/, "") === r.expected &&
          !!r.expected),
    ).length;
    const truncated = items.filter(
      (r) => r.data?.choices[0].finish_reason === "length",
    ).length;
    console.log(
      file,
      kind,
      n,
      "items",
      units.toFixed(3),
      "neurons",
      "p95",
      ms[Math.ceil(ms.length * 0.95) - 1],
      "ms",
      kind === "commentary"
        ? Math.ceil((units * 34560) / n) + " neurons/day"
        : "",
      kind === "summary"
        ? truncated + " truncated"
        : kind === "commentary" && file !== "constrained"
          ? "manual review"
          : accepted + " accepted",
    );
  }
}
console.log("Total reported neurons", total.toFixed(3));
