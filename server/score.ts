export const teams = [
  [
    "Smith",
    "Walker",
    "Green",
    "Head",
    "Marsh",
    "Carey",
    "Maxwell",
    "Starc",
    "Zampa",
    "Lyon",
    "Hazlewood",
  ],
  [
    "Sharma",
    "Patel",
    "Singh",
    "Yadav",
    "Gill",
    "Kumar",
    "Reddy",
    "Rana",
    "Das",
    "Jain",
    "Chawla",
  ],
];
export function fresh(innings = 1, seq = 0, target = 0) {
  return {
    innings,
    seq,
    target,
    game: Math.ceil(innings / 2),
    team: innings % 2 ? "AUS" : "IND",
    runs: 0,
    wickets: 0,
    legal: 0,
    a: 0,
    b: 1,
    started: 0,
    ended: false,
    outcome: null as "IND" | "AUS" | "tie" | null,
    delivery: 0,
    overRuns: 0,
  };
}
export type State = ReturnType<typeof fresh>;
export function next(s: State) {
  return s.ended ? fresh(s.innings + 1, s.seq, s.target ? 0 : s.runs + 1) : s;
}
export function windowFor(s: State) {
  const n = next(s);
  const over = n.started + 1;
  return over > 5
    ? { innings: n.innings + 1, over: 1 }
    : { innings: n.innings, over };
}
export function bucket(r: number) {
  return r <= 5 ? "0-5" : r <= 10 ? "6-10" : "11+";
}
export const buckets = ["0-5", "6-10", "11+"];
export function points(choice: string, r: number) {
  return [10, 3, 0][
    Math.abs(buckets.indexOf(choice) - buckets.indexOf(bucket(r)))
  ];
}
const choices = [
  "W",
  "Wd",
  "Nb",
  "0",
  "0",
  "0",
  "1",
  "1",
  "1",
  "1",
  "2",
  "2",
  "3",
  "4",
  "4",
  "6",
];
export function deliver(
  old: State,
  result = choices[Math.floor(Math.random() * choices.length)],
) {
  const s = { ...next(old) },
    side = (s.innings - 1) % 2;
  const batter = teams[side][s.a],
    nonStriker = teams[side][s.b];
  const over = Math.floor(s.legal / 6) + 1,
    bowler = teams[1 - side][11 - over];
  const extra = result === "Nb" || result === "Wd",
    wicket = result === "W",
    batRuns = Number(result) || 0,
    runs = batRuns + Number(extra);
  const number = (s.legal % 6) + 1;
  s.delivery = (s.delivery ?? 0) + 1;
  s.overRuns = (s.started === over ? (s.overRuns ?? 0) : 0) + runs;
  s.started = over;
  s.seq++;
  s.runs += runs;
  if (wicket) {
    s.wickets++;
    s.a = s.wickets + 1;
  }
  if (!extra) s.legal++;
  if ((batRuns % 2 === 1) !== (!extra && s.legal % 6 === 0))
    [s.a, s.b] = [s.b, s.a];
  s.ended =
    s.legal === 30 ||
    s.wickets === 10 ||
    Boolean(s.target && s.runs >= s.target);
  if (s.ended && s.target) {
    s.outcome =
      s.runs >= s.target ? "IND" : s.runs === s.target - 1 ? "tie" : "AUS";
  }
  return {
    type: "ball",
    game: s.game,
    delivery: s.delivery,
    extraType: extra ? result : null,
    matchId: "demo",
    seq: s.seq,
    innings: s.innings,
    over,
    number,
    batter,
    nonStriker,
    bowler,
    runs,
    batRuns,
    extras: Number(extra),
    legal: !extra,
    wicket,
    result,
    score: s,
    ts: Date.now(),
    line: "",
  };
}
export type Ball = ReturnType<typeof deliver>;

export function metrics(s: State) {
  const remaining = 30 - s.legal;
  const needed = Math.max(0, s.target - s.runs);
  return {
    overs: Math.floor(s.legal / 6) + "." + (s.legal % 6),
    runRate: s.legal ? (6 * s.runs) / s.legal : null,
    requiredRate:
      s.target && !s.ended && remaining ? (6 * needed) / remaining : null,
  };
}
