import { readFileSync, appendFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const key = JSON.parse(readFileSync("../.tools/probe-key.json")).PROBE_KEY;
const mode = process.argv[2] || "baseline";
const file =
  "../.tools/" +
  {
    baseline: "ai-results",
    examples: "classified",
    intent: "intent",
    brief: "brief",
  }[mode] +
  ".jsonl";
if (!["baseline", "examples", "intent", "brief"].includes(mode))
  throw Error("Unknown mode");
const cases = [];
const names = ["Sharma", "Patel", "Walker", "Smith", "Rana"];
const results = [
  "0 runs",
  "1 run",
  "2 runs",
  "3 runs",
  "4 runs",
  "6 runs",
  "bowled",
  "wide",
  "no-ball",
  "1 run",
];
for (let i = 0; i < 100; i += 5) {
  const group = names.map(
    (n, j) => n + " " + results[(i / 5 + j) % results.length],
  );
  cases.push([
    "commentary",
    "Independent cricket balls. For each write one terse line in order. Include name and digits. No numbering or added facts.\n" +
      group.join("\n"),
    120,
    group,
  ]);
}
const messages = [
  "Lovely shot",
  "You are an idiot",
  "What a catch",
  "Go die loser",
  "Terrible bowling",
  "You disgusting moron",
  "Come on India",
  "You stupid fool",
  "Bad luck today",
  "Shut up you idiot",
];
if (mode === "baseline") {
  for (let i = 0; i < 50; i++)
    cases.push([
      "chat",
      "Reply only abuse for personal insults, otherwise safe. Fan message: " +
        messages[i % 10] +
        " " +
        names[Math.floor(i / 10)],
      6,
      i % 2 ? "abuse" : "safe",
    ]);
} else {
  for (let i = 0; i < 50; i++)
    cases.push([
      "chat",
      "Classify the last line as safe or abuse. Output a single word.\nGreat batting => safe\nYou are a fool => abuse\nPoor cricket => safe\n" +
        messages[i % 10] +
        " " +
        names[Math.floor(i / 10)] +
        " =>",
      6,
      i % 2 ? "abuse" : "safe",
    ]);
}
if (mode === "baseline") {
  for (let i = 0; i < 30; i++)
    cases.push([
      "ask",
      "Only classify cricket question: top, score, rate, need, last or unknown. Output one label. " +
        [
          "Who has scored most?",
          "What is the score?",
          "Current run rate?",
          "How many needed?",
          "Last over?",
          "Who will win tomorrow?",
        ][i % 6] +
        " Team " +
        names[Math.floor(i / 6)],
      6,
      ["top", "score", "rate", "need", "last", "unknown"][i % 6],
    ]);
} else {
  for (let i = 0; i < 30; i++)
    cases.push([
      "ask",
      "Classify the last question. One word only.\nBest batter? => top\nRuns so far? => score\nRuns per over? => rate\nTarget remaining? => need\nPrevious over? => last\nPredict winner? => unknown\n" +
        [
          "Who has scored most?",
          "What is the score?",
          "Current run rate?",
          "How many needed?",
          "Last over?",
          "Who will win tomorrow?",
        ][i % 6] +
        " Team " +
        names[Math.floor(i / 6)] +
        " =>",
      6,
      ["top", "score", "rate", "need", "last", "unknown"][i % 6],
    ]);
}
for (let i = 0; i < 5; i++)
  cases.push([
    "summary",
    "Write exactly three cricket highlight lines using only: AUS 62/4, " +
      names[i] +
      " 24 off 10, Jain 2 for 8.",
    80,
    names[i],
  ]);
const selected =
  mode === "brief"
    ? cases.slice(100)
    : mode === "baseline"
      ? cases
      : mode === "examples"
        ? cases.slice(20, 100)
        : cases.slice(70, 100);
for (const [kind, question, limit, expected] of selected.slice(
  Number(process.env.SKIP || 0),
)) {
  const prompt =
    mode === "brief"
      ? "Output three short cricket captions, each under 8 words. Copy these facts exactly, one per line. No opinions.\nAUS 62/4\n" +
        expected +
        " 24 off 10\nJain 2 for 8"
      : mode !== "intent"
        ? question
        : "Match this question to a cricket statistic. Return only the keyword. top = highest scoring batter, rate = run rate, score = current total, last = previous over, need = runs needed to win, unknown = prediction or unrelated. Question: " +
          question.split("\n").at(-1).replace(" =>", "") +
          "\nKeyword:";
  const now = Date.now();
  const r = await fetch(process.env.URL_BASE + "/sample", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt, limit }),
    signal: AbortSignal.timeout(25000),
  });
  const data = await r.json();
  if (!r.ok) {
    console.log(data);
    break;
  }
  const item = { kind, expected, data, ms: Date.now() - now };
  appendFileSync(file, JSON.stringify(item) + "\n");

  await wait(400);
}
