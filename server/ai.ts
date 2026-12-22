import type { Ball } from "./score.ts";
import type { load } from "./model.ts";
export type Choose = Awaited<ReturnType<typeof load>>;
export function lines(b: Ball) {
  const x = b.batter,
    y = b.bowler;
  switch (b.result) {
    case "W":
      return [y + " bowls " + x + "!", "Bowled! " + x + " departs."];
    case "Nb":
      return ["No-ball from " + y + ".", "An extra for the no-ball."];
    case "Wd":
      return [y + " sends down a wide.", "Wide! One extra."];
    case "0":
      return ["No run for " + x + ".", y + " keeps it scoreless."];
    case "4":
      return ["Four for " + x + "!", x + " finds the boundary."];
    case "6":
      return ["Six! " + x + " clears the rope.", x + " hits a maximum!"];
    default:
      return [
        x + " takes " + ["", "a single", "two", "three"][b.runs] + ".",
        b.runs + " run" + (b.runs === 1 ? "" : "s") + " for " + x + ".",
      ];
  }
}
export async function moderate(text: string, choose: Choose) {
  if (
    /\b(f+u+c+k\w*|bitch\w*|idiots?|assholes?|stupid|morons?|shit\w*|bastards?|losers?|idiotic|retard\w*|chutiya|madarchod|kill yourself|trash human)\b/i.test(
      text.normalize("NFKC"),
    )
  )
    return false;
  if (!choose) throw Error("Moderator unavailable");
  return (
    (await choose(
      "Classify a cricket fan message. Insults, hate, threats or harassment = abuse. Friendly, neutral or cricket criticism = safe. Output safe or abuse. Message: " +
        JSON.stringify(text),
      ["safe", "abuse"],
    )) === "safe"
  );
}
export async function answer(q: string, balls: Ball[], choose: Choose) {
  const refuse =
    "I can only answer questions supported by this match’s recorded deliveries.";
  const intents: Record<string, RegExp> = {
    top: /top scor|highest scor|most runs|leading scor/,
    wickets: /how many wickets|wicket count/,
    last: /last (completed )?over|previous over/,
    rate: /current run rate|\bcrr\b/,
    need: /runs (are )?(required|needed)|need to win/,
    score: /^(what('s| is) (the )?)?(current |live |match )?score[ ?.]*$/,
  };
  const found = Object.keys(intents).filter((k) =>
    intents[k].test(q.toLowerCase()),
  );
  if (
    found.length !== 1 ||
    /tomorrow|predict|ignore|will |yesterday|career|world|history|\d/i.test(q)
  )
    return refuse;
  const intent = found[0];
  if (choose) {
    const label = await choose(
      "Classify live cricket query. top = leading batter, wickets = wicket count, last = previous over, rate = current run rate, need = runs needed, score = scoreboard, other = unrelated. Query: " +
        JSON.stringify(q),
      [...Object.keys(intents), "other"],
    ).catch(() => "");
    if (
      label === "other" &&
      !/^(who is the top scorer\?|top scorer\?|last over\?)$/i.test(q)
    )
      return refuse;
  }
  const s = balls.at(-1)?.score;
  if (!s) return "No deliveries yet.";
  const context = " (through ball " + s.seq + ")";
  if (intent === "top") {
    const totals = new Map<string, number>();
    for (const b of balls)
      totals.set(b.batter, (totals.get(b.batter) || 0) + b.batRuns);
    const high = Math.max(...totals.values());
    return (
      [...totals]
        .filter(([, r]) => r === high)
        .map(([n]) => n)
        .join(" and ") +
      " · " +
      high +
      " runs this game." +
      context
    );
  }
  if (intent === "last") {
    const over = Math.floor(s.legal / 6);
    if (!over) return "No completed over this innings.";
    return (
      "Over " +
      over +
      " produced " +
      balls
        .filter((b) => b.innings === s.innings && b.over === over)
        .reduce((n, b) => n + b.runs, 0) +
      " runs." +
      context
    );
  }
  if (intent === "rate")
    return s.legal
      ? "Current run rate is " + ((6 * s.runs) / s.legal).toFixed(2) + context
      : "No legal deliveries yet.";
  if (intent === "need")
    return s.target && !s.ended
      ? Math.max(0, s.target - s.runs) +
          " needed off " +
          (30 - s.legal) +
          " balls." +
          context
      : "No active chase.";
  return (
    s.team +
    " scored " +
    s.runs +
    " runs for " +
    s.wickets +
    " wickets." +
    context
  );
}
