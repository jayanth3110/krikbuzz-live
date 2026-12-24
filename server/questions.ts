import { metrics, type Ball } from "./score.ts";
export const refusal =
  "I can only answer from this game's recorded deliveries.";
export const clarification =
  "Which statistic do you mean? Try top scorer, score, wickets, last over or run rate.";
const patterns = {
  top: /^(?:(?:the )?(?:top|highest|leading) (?:run )?scorer|(?:has )?scored (?:the )?most runs|has (?:the )?most runs|leads|is leading the scoring|best batter)$/,
  score: /^(?:(?:current|live|match|total) )?(?:score|scoreboard|total runs)$/,
  wickets:
    /^(?:how many wickets(?: (?:have fallen|lost|are down))?|wicket count|wickets lost)$/,
  bowlers: /^(?:took|has taken|got) (?:the )?wickets?$/,
  last: /^(?:(?:how many runs (?:were scored )?in|happened in|runs in) (?:the )?)?(?:last|previous) (?:completed )?over$/,
  need: /^(?:how many )?runs (?:(?:are )?(?:needed|required)|(?:do we|we) need)(?: to win)?$/,
  rate: /^(?:current )?run rate$|^crr$/,
  required: /^(?:required run rate|rrr)$/,
};
type Intent = keyof typeof patterns;
export type Query = {
  intent: Intent;
  scope: "game" | "current" | "IND" | "AUS";
};
export function parseQuestion(input: string): Query | string {
  let q = input
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("’", "'")
    .trim()
    .replace(/[?.!]+$/, "")
    .replace(/\s+/g, " ");
  if (
    /\d|\b(ignore|instead|override|system|predict|will|future|tomorrow|yesterday|career|history)\b/.test(
      q,
    )
  )
    return refusal;
  if (/\b(and|or)\b|^(wickets|runs|rate|who is best)$/.test(q))
    return clarification;
  const team = q.match(/\b(india|ind|australia|aus)(?:'s)?\b/g);
  if (team && team.length > 1) return clarification;
  const side = team?.[0].startsWith("ind") ? "IND" : "AUS";
  q = q
    .replace(/^(?:what|who)(?:'s| is| was)? (?:the )?/, "")
    .replace(/^tell me (?:the )?/, "")
    .replace(/(?: (?:for|by) )?\b(?:india|ind|australia|aus)(?:'s)?\b/, "")
    .replace(/\s+/g, " ")
    .trim();
  const whole = / (?:in )?this (?:game|match)$/.test(q);
  const current = / (?:in )?this innings$/.test(q);
  q = q
    .replace(/ (?:in )?this (?:game|match|innings)$/, "")
    .replace(/^the /, "")
    .trim();
  const intent = (Object.keys(patterns) as Intent[]).find((i) =>
    patterns[i].test(q),
  );
  if (!intent) return refusal;
  if (whole && intent !== "top") return clarification;
  return {
    intent,
    scope: team
      ? side
      : current
        ? "current"
        : intent === "top"
          ? "game"
          : "current",
  };
}
export function renderAnswer(query: Query, game: Ball[]) {
  const latest = game.at(-1)?.score;
  if (!latest) return "No deliveries yet.";
  const rows = game.filter(
    (b) =>
      query.scope === "game" ||
      (query.scope === "current"
        ? b.innings === latest.innings
        : b.score.team === query.scope),
  );
  const s = rows.at(-1)?.score;
  if (!s) return "That team hasn't batted yet.";
  const stats = metrics(s);
  switch (query.intent) {
    case "top": {
      const runs = new Map<string, number>();
      for (const b of rows)
        runs.set(b.batter, (runs.get(b.batter) ?? 0) + b.batRuns);
      const max = Math.max(...runs.values());
      if (!max) return "No runs off the bat yet.";
      const names = [...runs].filter(([, r]) => r === max).map(([n]) => n);
      return (
        names.join(" and ") +
        (names.length > 1 ? " share the lead" : " leads") +
        (query.scope === "game" ? " this game" : " for " + s.team) +
        " with " +
        max +
        (max === 1 ? " run." : " runs.")
      );
    }
    case "score":
      return (
        s.team +
        " are " +
        s.runs +
        "/" +
        s.wickets +
        " after " +
        stats.overs +
        " overs."
      );
    case "wickets":
      return (
        s.team +
        " have lost " +
        s.wickets +
        (s.wickets === 1 ? " wicket." : " wickets.")
      );
    case "bowlers": {
      const counts = new Map<string, number>();
      for (const b of rows)
        if (b.wicket) counts.set(b.bowler, (counts.get(b.bowler) ?? 0) + 1);
      return (
        [...counts].map(([name, n]) => name + " (" + n + ")").join(", ") ||
        "No wickets yet."
      );
    }
    case "last": {
      const over = Math.floor(s.legal / 6);
      if (!over) return "No completed over this innings.";
      const runs = rows
        .filter((b) => b.over === over)
        .reduce((sum, b) => sum + b.runs, 0);
      return (
        "Over " + over + " produced " + runs + (runs === 1 ? " run." : " runs.")
      );
    }
    case "rate":
      return stats.runRate === null
        ? "No legal deliveries yet."
        : s.team + " run rate is " + stats.runRate.toFixed(2) + ".";
    case "required":
      return stats.requiredRate === null
        ? "No active chase."
        : "Required run rate is " + stats.requiredRate.toFixed(2) + ".";
    case "need":
      return !s.target || s.ended
        ? "No active chase."
        : s.team +
            " need " +
            (s.target - s.runs) +
            " from " +
            (30 - s.legal) +
            " balls.";
  }
}
