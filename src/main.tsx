import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ShieldCheck,
  Radio,
  ClipboardList,
  Trophy,
  MessageCircle,
  Clock3,
  Sparkles,
  ArrowRight,
  Send,
  X,
  Check,
  Mic,
} from "lucide-react";
import {
  windowFor,
  teams,
  buckets,
  type Ball,
  type State,
} from "../server/score.ts";
import "@fontsource-variable/inter/index.css";
import "@fontsource/anton/latin-400.css";
import "./style.css";
type Chat = {
  userId: number;
  id: number;
  name: string;
  text: string;
  ts: number;
};
type Rank = { id: number; name: string; points: number };
type Snapshot = {
  match: State;
  balls: Ball[];
  chat: Chat[];
  ranks: Rank[];
  saved: number;
};
type PickRow = {
  innings: number;
  over: number;
  bucket: string;
  points: number | null;
  void: boolean;
  runs?: number | null;
};
type Account = { token: string; user: { id: number; name: string } };
const base = "/api/matches/demo";
async function api(path: string, body?: unknown, token?: string) {
  const r = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  if (r.status === 429)
    throw Object.assign(Error(data.error), {
      retryAfter: Number(r.headers.get("Retry-After")),
    });
  if (!r.ok)
    throw Error(
      r.status === 401 && token
        ? "Sign in required"
        : data.error || "Please retry",
    );
  return data;
}
function describe(b: Ball) {
  if (b.line) return b.line;
  if (b.wicket) return b.batter + " is out. Wicket for " + b.bowler + ".";
  if (!b.legal)
    return (
      b.bowler +
      " · " +
      (b.result === "Wd" ? "Wide" : "No-ball") +
      ". One extra."
    );
  return (
    b.batter +
    ({
      0: " plays a dot ball.",
      1: " takes a single.",
      4: " scores four.",
      6: " hits a six.",
    }[b.batRuns] ?? " adds " + b.batRuns + " runs.")
  );
}
const overs = (n: number) => Math.floor(n / 6) + "." + (n % 6);
const rate = (a: number, n: number) => (n ? (a / n).toFixed(2) : "—");
function cached(): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem("score") || "null");
  } catch {
    return null;
  }
}
function useLive() {
  const reconnect = useRef<() => void>(() => {});
  const [data, set] = useState<Snapshot | null>(cached),
    [status, show] = useState("Connecting");
  useEffect(() => {
    let stop = false,
      ws: WebSocket | undefined,
      retryTimer = 0,
      heartbeat = 0,
      generation = 0;
    let rankSeq = 0;
    let current = cached(),
      delay = 500;
    function save(d: Snapshot) {
      current = d;
      set(d);
      try {
        localStorage.setItem(
          "score",
          JSON.stringify({ ...d, chat: [], ranks: [] }),
        );
      } catch {}
    }
    function disconnect() {
      generation++;
      clearTimeout(retryTimer);
      clearInterval(heartbeat);
      ws?.close();
      ws = undefined;
    }
    function retry() {
      disconnect();
      if (stop) return;
      if (!navigator.onLine) {
        show("Offline");
        return;
      }
      show("Reconnecting");
      retryTimer = window.setTimeout(connect, delay + Math.random() * 300);
      delay = Math.min(8000, delay * 2);
    }
    async function refreshExtras(id: number) {
      const extras: {
        seq: number;
        chat: Chat[];
        ranks: Rank[];
        commentary: { seq: number; line: string }[];
      } = await api(base + "/updates");
      if (id !== generation || !current) return;
      const lines = new Map(extras.commentary.map((b) => [b.seq, b.line]));
      const chat = new Map(
        [...extras.chat, ...current.chat].map((m) => [m.id, m]),
      );
      save({
        ...current,
        chat: [...chat.values()].sort((a, b) => a.id - b.id).slice(-50),
        ranks: extras.seq < rankSeq ? current.ranks : extras.ranks,
        balls: current.balls.map((b) =>
          !b.line && lines.has(b.seq) ? { ...b, line: lines.get(b.seq)! } : b,
        ),
      });
    }
    async function connect() {
      disconnect();
      const id = generation;
      if (stop || !navigator.onLine) {
        if (!stop) show("Offline");
        return;
      }
      show(current ? "Reconnecting" : "Connecting");
      try {
        if (!current) {
          const snap = await api(base + "/snapshot");
          if (id !== generation) return;
          save({ ...snap, saved: Date.now() });
        }
        const socket = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/ws?matchId=demo&since=" +
            current!.match.seq,
        );
        ws = socket;
        let lastSeen = Date.now(),
          lastPing = lastSeen;
        heartbeat = window.setInterval(() => {
          if (Date.now() - lastSeen > 30000) return retry();
          if (
            socket.readyState === WebSocket.OPEN &&
            Date.now() - lastPing >= 15000
          ) {
            lastPing = Date.now();
            socket.send("ping");
          }
        }, 5000);
        socket.onclose = (e) => {
          if (id !== generation) return;
          if (e.code === 1008) current = null;
          retry();
        };
        socket.onmessage = (e) => {
          if (id !== generation || !current) return;
          lastSeen = Date.now();
          const d = current;
          let m;
          try {
            m = JSON.parse(e.data);
          } catch {
            return retry();
          }
          if (m.type === "ready" || m.type === "pong") {
            if (m.through !== d.match.seq) return retry();
            if (m.type === "ready") {
              delay = 500;
              show(m.fixture ? "Preview" : "Live");
              void refreshExtras(id).catch(() => {});
            }
          } else if (m.type === "ball") {
            if (m.seq <= d.match.seq) return;
            if (m.seq !== d.match.seq + 1 || m.score?.seq !== m.seq)
              return retry();
            save({
              ...d,
              match: m.score,
              balls: [...(m.score.game === d.match.game ? d.balls : []), m],
              saved: Date.now(),
            });
          } else if (m.type === "commentary") {
            save({
              ...d,
              balls: d.balls.map((b) =>
                b.seq === m.seq ? { ...b, line: m.line } : b,
              ),
            });
          } else if (m.type === "leaderboard") {
            rankSeq = m.seq;
            save({ ...d, ranks: m.ranks });
          } else if (m.type === "chat")
            save({
              ...d,
              chat: [
                ...d.chat.filter((c) => c.id !== m.message.id),
                m.message,
              ].slice(-50),
            });
        };
      } catch {
        if (id === generation) retry();
      }
    }
    reconnect.current = connect;
    void connect();
    const offline = () => {
      disconnect();
      show("Offline");
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", connect);
    return () => {
      stop = true;
      disconnect();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", connect);
    };
  }, []);
  return { data, status, reconnect };
}
const tabs = ["Live", "Scorecard", "Ranks", "Chat"];
const icons = [Radio, ClipboardList, Trophy, MessageCircle];
function App() {
  const { data, status, reconnect } = useLive();
  const [tab, go] = useState(0),
    [account, login] = useState<Account>(),
    [auth, open] = useState(false),
    [signup, register] = useState(false);
  const [frozen, freeze] = useState<Ball[] | null>(null);
  const [prior, setPrior] = useState<Ball[] | null>(null);
  const [chatError, setChatError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const composer = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(
      () => setCooldown((n) => Math.max(0, n - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    const node = log.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [tab, data?.chat.at(-1)?.id]);
  const [message, setMessage] = useState(""),
    [question, ask] = useState(""),
    [reply, answer] = useState<{
      question: string;
      answer: string;
      context?: string;
      seq?: number;
      game?: number;
    }>(),
    [busy, setBusy] = useState<Record<string, boolean>>({}),
    [error, alert] = useState("");
  const [draft, draftPick] = useState<PickRow>();
  const [picks, setPicks] = useState<PickRow[]>([]),
    [compact, collapse] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const s = data?.match,
    live = status === "Live";
  useEffect(() => {
    const scroll = () =>
      collapse(
        (document.querySelector(".hero")?.getBoundingClientRect().bottom ??
          1) <= 0,
      );
    scroll();
    window.addEventListener("scroll", scroll);
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  useEffect(() => {
    if (auth) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    } else dialog.current?.close();
  }, [auth, signup]);
  useEffect(() => {
    if (!compact || tab !== 0) freeze(null);
    else if (!frozen && data) freeze(data.balls);
  }, [compact, tab]);
  useEffect(() => {
    if (!account) return;
    const payload = account.token.split(".")[1];
    const { exp } = JSON.parse(
      atob(payload.replaceAll("-", "+").replaceAll("_", "/")),
    );
    const timer = window.setTimeout(
      () => {
        login(undefined);
        setPicks([]);
        alert("Session expired. Sign in again to participate.");
      },
      Math.max(0, exp * 1000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [account]);
  const requestId = useRef(0);
  async function refresh() {
    const id = ++requestId.current;
    if (!account || !live) return;
    try {
      const history = await api(
        base + "/predictions",
        undefined,
        account.token,
      );
      if (id === requestId.current) setPicks(history);
    } catch (error) {
      if (id !== requestId.current) return;
      if (error instanceof Error && error.message === "Sign in required") {
        login(undefined);
        setPicks([]);
        alert("Session expired. Sign in again to participate.");
      } else alert("Could not refresh your picks. Reopen Ranks to retry.");
    }
  }
  useEffect(() => {
    void refresh();
  }, [
    tab,
    account,
    s?.innings,
    s?.started,
    s?.ended,
    s?.legal && s.legal % 6 === 0,
    live,
  ]);
  async function run(key: string, action: () => Promise<void>) {
    if (busy[key]) return;
    alert("");
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await action();
    } catch (e: any) {
      if (key === "pick") void refresh();
      alert(e.message);
      if (e.message === "Sign in required") {
        login(undefined);
        setPicks([]);
        open(true);
      }
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  }
  if (!data || !s)
    return (
      <main className="loading" role="status">
        <h1>Krikbuzz</h1>
        <div className="skeleton" aria-hidden="true" />
        {status === "Offline"
          ? "Offline · No saved score"
          : status + " to the match…"}{" "}
        <button onClick={() => reconnect.current()}>Retry</button>
      </main>
    );
  const { balls, chat, ranks } = data;
  const innings = balls.filter((b) => b.innings === s.innings),
    last = innings.at(-1);
  const current = innings.filter((b) => b.over === s.started),
    target = windowFor(s);
  const pick = picks.find(
    (p) => p.innings === target.innings && p.over === target.over,
  );
  const left = 30 - s.legal,
    needed = s.target - s.runs,
    side = (s.innings - 1) % 2;
  const outcome =
    needed <= 0 ? "India win" : needed === 1 ? "Match tied" : "Australia win";
  const overEnd = s.ended || (last?.legal && s.legal % 6 === 0);
  const chase = s.target
    ? s.ended
      ? outcome
      : needed + " needed off " + left
    : "First innings";
  const askNow = (q: string) =>
    run("ask", async () => {
      if (!q.trim() || !(live || status === "Preview")) return;
      const result = await api(base + "/ask", { question: q.trim() });
      answer({ ...result, question: q.trim() });
      ask("");
    });
  const navigate = (i: number) => {
    collapse(false);
    freeze(null);
    setPrior(null);
    go(i);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document.getElementById("match-content")?.focus({ preventScroll: true }),
    );
  };
  const Speech =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;
  const nav = tabs.map((t, i) => {
    const Icon = icons[i];
    return (
      <button
        key={i}
        onClick={() => navigate(i)}
        aria-current={tab === i ? "page" : undefined}
      >
        <Icon />
        {i === 2 ? (
          <>
            <span className="mobile">Ranks</span>
            <span className="wide">Leaderboard</span>
          </>
        ) : (
          <>
            <span className="mobile">{t}</span>
            <span className="wide">
              {i === 0 ? "Live match" : i === 3 ? "Fan chat" : t}
            </span>
          </>
        )}
      </button>
    );
  });
  const position = ranks.findIndex((r) => r.id === account?.user.id);
  const settled = picks.filter((p) => p.points !== null && !p.void);
  const locked = picks.find(
    (p) =>
      !p.void &&
      p.points === null &&
      p.innings === s.innings &&
      p.over === s.started,
  );
  const prediction = (
    <section className="predict">
      <div className="sectionHead">
        <h2>Predict over {target.over}</h2>
        <small>
          <Clock3 />
          {overEnd || !last
            ? "Closes on next delivery"
            : "Locks in " + (6 - (s.legal % 6)) + " legal balls"}
        </small>
      </div>
      <div
        className="choices"
        role="group"
        aria-label={"Predict runs for over " + target.over}
      >
        {buckets.map((b, i) => (
          <button
            key={b}
            aria-pressed={pick?.bucket === b}
            disabled={!!pick || busy.pick || !live}
            onClick={() =>
              account
                ? run("pick", async () => {
                    draftPick({
                      ...target,
                      bucket: b,
                      points: null,
                      void: false,
                    });
                    await api(
                      base + "/predictions",
                      { ...target, bucket: b },
                      account.token,
                    );
                    await refresh();
                    draftPick(undefined);
                  })
                : (draftPick({
                    ...target,
                    bucket: b,
                    points: null,
                    void: false,
                  }),
                  open(true))
            }
          >
            {["0–5", "6–10", "11+"][i]}
            {pick?.bucket === b && <Check />}
          </button>
        ))}
      </div>
      {draft && account && !pick && !busy.pick && (
        <small role="status">
          {draft.innings === target.innings && draft.over === target.over
            ? "Tap " + draft.bucket + " to confirm your choice."
            : "That prediction window closed."}
        </small>
      )}
      <div role="status" className="pickState">
        {busy.pick
          ? "Saving prediction…"
          : pick
            ? "Saved · " + pick.bucket + " runs"
            : null}
        {locked && (
          <div>
            Over {locked.over} · Locked · Your pick {locked.bucket}
          </div>
        )}
      </div>
      {target.innings !== s.innings && <small>Next innings</small>}
    </section>
  );
  const leaderboard = (
    <section className="ladder">
      <h2>{tab === 2 ? "Live rankings" : "Leaderboard"}</h2>
      {ranks.length === 0 ? (
        <p>Predict an over to join the rankings.</p>
      ) : (
        <>
          <div className="rankLabels">
            <span>#　 Fan</span>
            <span>Points</span>
          </div>
          {ranks.slice(0, tab === 2 ? ranks.length : 3).map((r, i) => (
            <div key={r.id} className="rank" data-self={position === i}>
              <span>{i + 1}</span>
              <i>{r.name[0]}</i>
              <strong>{position === i ? "You" : r.name}</strong>
              <b>{r.points}</b>
            </div>
          ))}
        </>
      )}
      {tab !== 2 && (
        <button className="rankLink" onClick={() => navigate(2)}>
          View all rankings →
        </button>
      )}
    </section>
  );
  const personal = (
    <div className="personal">
      {account ? (
        <div className="myStats" aria-live="polite">
          <b>You</b>
          <span>Rank {position < 0 ? "—" : "#" + (position + 1)}</span>
          <b>{ranks[position]?.points ?? 0} pts</b>
          <span>
            {settled.filter((p) => p.points === 10).length}/{settled.length}{" "}
            exact
          </span>
        </div>
      ) : (
        <button className="rankLink" onClick={() => open(true)}>
          Sign in to track your picks
        </button>
      )}
      {prediction}
      <h2>My predictions</h2>
      {!picks.length ? (
        <p>No predictions yet.</p>
      ) : (
        <div className="tableWrap">
          <table aria-label="My predictions">
            <thead>
              <tr>
                <th>Over</th>
                <th>My pick</th>
                <th>Runs</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {picks.map((p) => (
                <tr key={p.innings + "-" + p.over}>
                  <td>
                    G{Math.ceil(p.innings / 2)} ·{" "}
                    {p.innings % 2 ? "AUS" : "IND"} {p.over}
                  </td>
                  <td>{p.bucket}</td>
                  <td>{p.runs ?? "—"}</td>
                  <td>
                    {p.void
                      ? "Void"
                      : p.points !== null
                        ? "+" + p.points
                        : p === pick
                          ? "Saved"
                          : "Locked"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
  const room = (
    <section className="fanRoom">
      {tab === 3 && (
        <div className="rankHero">
          <h1>
            {s.team} {s.runs}/{s.wickets} ({overs(s.legal)})
          </h1>
          <small>
            {status} · {chase}
          </small>
        </div>
      )}
      <div className="sectionHead">
        <h2>Fan chat</h2>
        <small>
          <ShieldCheck size={16} />
          Moderated
        </small>
      </div>
      <div className="messages" ref={log} role="log" aria-label="Fan messages">
        {!chat.length && <p>Start the conversation.</p>}
        {chat.map((c) => (
          <div key={c.id} data-self={account?.user.id === c.userId}>
            <i>{c.name[0]}</i>
            <div>
              <strong>{account?.user.id === c.userId ? "You" : c.name}</strong>
              <time dateTime={new Date(c.ts).toISOString()}>
                {new Date(c.ts).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              <div>{c.text}</div>
            </div>
          </div>
        ))}
      </div>
      {chatError && (
        <div className="chatError" role="alert">
          <button onClick={() => composer.current?.focus()}>Edit</button>
          <strong>Message not sent</strong>
          <div>{chatError}</div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!live || cooldown || !message.trim()) return;
          if (!account) return open(true);
          setChatError("");
          run("chat", async () => {
            try {
              await api(base + "/chat", { text: message }, account.token);
              setMessage("");
            } catch (err) {
              if (err instanceof Error && err.message === "Sign in required")
                throw err;
              if (err instanceof Error && "retryAfter" in err)
                setCooldown(Number(err.retryAfter) || 10);
              else
                setChatError(
                  err instanceof Error ? err.message : "Please retry.",
                );
            }
          });
        }}
      >
        <input
          ref={composer}
          aria-label="Chat message"
          placeholder="Type a message…"
          value={message}
          maxLength={200}
          readOnly={busy.chat}
          required
          onChange={(e) => {
            setChatError("");
            setMessage(e.target.value);
          }}
        />
        <button
          disabled={!live || busy.chat || !!cooldown || !message.trim()}
          aria-label="Send message"
        >
          <Send />
        </button>
      </form>
      <small role="status">
        {cooldown
          ? "Try again in " + cooldown + "s"
          : busy.chat
            ? "Checking your message…"
            : "5 messages per 10 seconds"}
      </small>
    </section>
  );
  const err = error && (
    <div className="error" role="alert">
      {error}{" "}
      <button aria-label="Dismiss error" onClick={() => alert("")}>
        <X />
      </button>
    </div>
  );
  return (
    <>
      <a className="skip" href="#match-content">
        Skip to match content
      </a>
      <header>
        <div>
          <button className="logo" onClick={() => navigate(0)}>
            <em>K</em>Krikbuzz
          </button>
          <nav aria-label="Match">
            {nav}
            <button
              onClick={() => {
                navigate(0);
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLInputElement>(".ask input")
                    ?.focus(),
                );
              }}
            >
              Krik AI
            </button>
          </nav>
          <button
            className="account"
            onClick={() =>
              account ? (login(undefined), setPicks([])) : open(true)
            }
          >
            {account ? "Sign out · " + account.user.name : "Sign in"}
          </button>
        </div>
      </header>
      {compact && (
        <div className="strip" role="status">
          <b>● {status}</b> {s.team} {s.runs}/{s.wickets} ({overs(s.legal)}){" "}
          <b>{chase}</b>
        </div>
      )}
      {!live && status !== "Preview" && (
        <div className="offline" role="status">
          {status} · Last updated{" "}
          {new Date(data.saved).toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
          })}{" "}
          IST
          <button onClick={() => reconnect.current()}>Retry</button>
        </div>
      )}
      {!auth && err}
      <main
        id="match-content"
        tabIndex={-1}
        aria-label={tabs[tab]}
        className={tab ? "sub" : ""}
      >
        <article>
          {tab === 0 ? (
            <>
              <div className={s.target ? "hero" : "hero aus"}>
                <small>
                  <span>●</span> {status}　 /　 T5 Demo
                </small>
                <h3>
                  {s.team === "IND" ? "🇮🇳" : "🇦🇺"} {s.team}
                </h3>
                <div
                  className="score"
                  aria-atomic="true"
                  aria-live={compact ? "off" : "polite"}
                >
                  {s.runs}/{s.wickets} <strong>({overs(s.legal)})</strong>
                </div>
                <h3>
                  {s.target
                    ? "🇦🇺 AUS " +
                      (s.target - 1) +
                      "/" +
                      balls.filter((b) => b.innings < s.innings && b.wicket)
                        .length +
                      " (" +
                      overs(
                        balls.filter((b) => b.innings < s.innings && b.legal)
                          .length,
                      ) +
                      ")"
                    : "🇮🇳 IND · Yet to bat"}
                </h3>
                <h1>
                  {s.target && !s.ended ? (
                    <>
                      <b>{needed}</b> runs needed off <b>{left}</b> balls
                    </>
                  ) : s.ended ? (
                    s.target ? (
                      outcome
                    ) : (
                      "India need " + (s.runs + 1) + " to win"
                    )
                  ) : (
                    <>
                      <b>{left}</b> balls remaining
                    </>
                  )}
                </h1>
                <div className="progress">
                  <progress
                    value={s.target ? Math.min(s.target, s.runs) : s.legal}
                    max={s.target || 30}
                    aria-label="Innings progress"
                  />
                  {s.target ? "Target " + s.target : "First innings"}
                </div>
              </div>
              <div className="metrics">
                <span>
                  CRR <strong>{rate(s.runs * 6, s.legal)}</strong>
                </span>
                {!!s.target && (
                  <span>
                    RRR{" "}
                    <strong>{s.ended ? "—" : rate(needed * 6, left)}</strong>
                  </span>
                )}
                <div>
                  This over{" "}
                  {current.map((b) => (
                    <i key={b.seq} data-r={b.result}>
                      {b.result}
                    </i>
                  ))}
                  {Array.from(
                    { length: 6 - current.filter((b) => b.legal).length },
                    (_, i) => (
                      <i key={"e" + i} />
                    ),
                  )}
                </div>
              </div>
              <div className="players">
                {[s.a, s.b]
                  .filter((i) => i < 11)
                  .map((i) => {
                    const n = teams[side][i],
                      f = innings.filter((b) => b.batter === n);
                    return (
                      <span key={n}>
                        {n}{" "}
                        <b>
                          {f.reduce((r, b) => r + b.batRuns, 0)}
                          {s.a === i ? "*" : ""}
                        </b>{" "}
                        ({f.filter((b) => b.result !== "Wd").length})
                      </span>
                    );
                  })}
                {last && (
                  <span>
                    {last.bowler}{" "}
                    <b>
                      {
                        innings.filter(
                          (b) => b.bowler === last.bowler && b.wicket,
                        ).length
                      }
                      /
                      {innings
                        .filter((b) => b.bowler === last.bowler)
                        .reduce((r, b) => r + b.runs, 0)}
                    </b>
                  </span>
                )}
              </div>
              <div className="mobile">{prediction}</div>
              <section className="ask" aria-label="Krik AI">
                <div role="status">
                  {busy.ask
                    ? "Checking the scorecard…"
                    : reply && (
                        <div className="krik">
                          <h2>
                            <Sparkles /> Krik AI
                          </h2>
                          <p>{reply.question}</p>
                          <div>
                            {reply.answer}
                            {reply.context && (
                              <small>
                                {reply.context} · Ball {reply.seq}
                              </small>
                            )}
                            {reply.game === s.game && (
                              <button onClick={() => navigate(1)}>
                                View scorecard →
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    askNow(question);
                  }}
                >
                  <Sparkles />
                  <input
                    required
                    maxLength={300}
                    readOnly={busy.ask}
                    value={question}
                    onChange={(e) => ask(e.target.value)}
                    placeholder="Ask the match"
                    aria-label="Ask the match"
                  />
                  {Speech && !question ? (
                    <button
                      type="button"
                      aria-label="Dictate question"
                      onClick={() => {
                        const r = new Speech();
                        r.lang = "en-IN";
                        r.onresult = (e: any) =>
                          ask(e.results[0][0].transcript);
                        r.onerror = () =>
                          alert("Voice unavailable. Type your question.");
                        r.start();
                      }}
                    >
                      <Mic />
                    </button>
                  ) : (
                    <button
                      aria-label="Ask"
                      disabled={(!live && status !== "Preview") || busy.ask}
                    >
                      <ArrowRight />
                    </button>
                  )}
                </form>
                <div className="chips">
                  {[
                    ...(balls.length ? ["Top scorer?"] : []),
                    ...(s.legal >= 6 ? ["Last over?"] : []),
                    ...(reply
                      ? [
                          s.target && !s.ended
                            ? "Required run rate?"
                            : "Current run rate?",
                          "Who took the wickets?",
                        ]
                      : []),
                  ].map((q) => (
                    <button
                      key={q}
                      disabled={(!live && status !== "Preview") || busy.ask}
                      onClick={() => askNow(q)}
                    >
                      {q}
                      <ArrowRight />
                    </button>
                  ))}
                </div>
              </section>
              <h2 className="feedTitle">Commentary</h2>
              {!balls.length && <p>Waiting for the first delivery…</p>}
              {[...(frozen || balls)].reverse().map((b) => (
                <div className="delivery" key={b.seq}>
                  <strong>
                    {b.over - 1}.{b.number}
                  </strong>
                  <i data-r={b.result}>{b.result}</i>
                  <span>
                    {describe(b)}{" "}
                    <small className="lineSource">
                      {b.line ? "AI" : "Ball data"}
                    </small>
                  </span>
                </div>
              ))}
            </>
          ) : tab === 1 ? (
            <>
              <div className="history">
                <button aria-pressed={!prior} onClick={() => setPrior(null)}>
                  Current game
                </button>
                {s.game > 1 && (
                  <button
                    aria-pressed={!!prior}
                    onClick={() =>
                      run("previous", async () =>
                        setPrior((await api(base + "/previous")).balls),
                      )
                    }
                  >
                    Previous game
                  </button>
                )}
              </div>
              <Scorecard balls={prior || balls} />
            </>
          ) : tab === 2 ? (
            <>
              <div className="rankHero">
                <Trophy />
                <h1>Leaderboard</h1>
                <small>
                  {status} · {s.team} {s.runs}/{s.wickets} ({overs(s.legal)})
                </small>
              </div>
              <div className="rankGrid">
                {leaderboard}
                {personal}
              </div>
            </>
          ) : (
            room
          )}
        </article>
        {tab === 0 && (
          <aside className="wide">
            {prediction}
            {leaderboard}
            {room}
          </aside>
        )}
      </main>
      {compact && (
        <button className="jump" onClick={() => navigate(0)}>
          ↑ Jump to live{" "}
          {frozen?.length && frozen.at(-1)!.seq < s.seq
            ? " · " + (s.seq - frozen.at(-1)!.seq) + " new"
            : ""}
        </button>
      )}
      <footer role="navigation" aria-label="Match">
        {nav}
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="account-title"
        onCancel={(e) => {
          e.preventDefault();
          open(false);
        }}
        onClose={(e) => {
          if (!e.currentTarget.open)
            e.currentTarget.querySelector("form")?.reset();
        }}
      >
        <button
          className="close"
          aria-label="Close"
          onClick={() => open(false)}
        >
          <X />
        </button>
        <h2 id="account-title">{signup ? "Create account" : "Sign in"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (status === "Offline") return;
            const form = e.currentTarget;
            const body = Object.fromEntries(new FormData(form));
            run("login", async () => {
              login(
                await api("/api/auth/" + (signup ? "signup" : "login"), body),
              );
              form.reset();
              register(false);
              open(false);
            });
          }}
        >
          {signup && (
            <input
              name="name"
              aria-label="Display name"
              placeholder="Display name"
              maxLength={40}
              required
            />
          )}
          <input
            name="email"
            autoComplete="username"
            type="email"
            aria-label="Email"
            placeholder="Email"
            required
          />
          <input
            name="password"
            maxLength={256}
            autoComplete={signup ? "new-password" : "current-password"}
            aria-label="Password"
            type="password"
            placeholder="Password · 8+ characters"
            minLength={8}
            required
          />
          <button disabled={busy.login || status === "Offline"}>
            {busy.login
              ? "Please wait…"
              : signup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
        <button
          disabled={busy.login}
          onClick={() => {
            alert("");
            register(!signup);
          }}
        >
          {signup ? "Already registered? Sign in" : "New fan? Create account"}
        </button>
        <button className="guestExit" onClick={() => open(false)}>
          Continue as guest
        </button>
        {auth && err}
      </dialog>
    </>
  );
}
function summary(s: State) {
  if (s.outcome)
    return s.outcome === "tie"
      ? "Match tied"
      : s.outcome === "IND"
        ? "India win"
        : "Australia win";
  if (!s.target)
    return s.ended
      ? "India need " + (s.runs + 1) + " to win"
      : "Australia batting · " + (30 - s.legal) + " balls remaining";
  return (
    "India need " + (s.target - s.runs) + " from " + (30 - s.legal) + " balls"
  );
}
function Scorecard({ balls }: { balls: Ball[] }) {
  return (
    <>
      <h2>Scorecard</h2>
      {balls.length > 0 && (
        <p className="summary">{summary(balls.at(-1)!.score)}</p>
      )}
      {!balls.length && <p>Waiting for play.</p>}
      {[...new Set(balls.map((b) => b.innings))].reverse().map((n) => {
        const f = balls.filter((b) => b.innings === n),
          s = f.at(-1)!.score;
        return (
          <section className="card" key={n}>
            <h2>
              {s.team}　{s.runs}/{s.wickets} ({overs(s.legal)})
            </h2>
            <div className="tableWrap">
              <table aria-label={s.team + " batting"}>
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th>R</th>
                    <th>B</th>
                    <th>4s</th>
                    <th>6s</th>
                    <th>SR</th>
                  </tr>
                </thead>
                <tbody>
                  {[...new Set(f.flatMap((b) => [b.batter, b.nonStriker]))].map(
                    (name) => {
                      const a = f.filter((b) => b.batter === name),
                        r = a.reduce((r, b) => r + b.batRuns, 0),
                        count = a.filter((b) => b.result !== "Wd").length;
                      return (
                        <tr key={name}>
                          <td>
                            {name}
                            {a.some((b) => b.wicket) ? (
                              <small>
                                out · {a.find((b) => b.wicket)?.bowler}
                              </small>
                            ) : (
                              " *"
                            )}
                          </td>
                          <td>{r}</td>
                          <td>{count}</td>
                          <td>{a.filter((b) => b.batRuns === 4).length}</td>
                          <td>{a.filter((b) => b.batRuns === 6).length}</td>
                          <td>{rate(100 * r, count)}</td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
            <p>
              Extras {f.reduce((r, b) => r + b.extras, 0)} ·{" "}
              {f.filter((b) => b.result === "Wd").length} Wd ·{" "}
              {f.filter((b) => b.result === "Nb").length} Nb
            </p>
            <p>
              Fall of wickets{" "}
              {f
                .filter((b) => b.wicket)
                .map(
                  (b) =>
                    b.score.runs +
                    "-" +
                    b.score.wickets +
                    " " +
                    b.batter +
                    " (" +
                    overs(b.score.legal) +
                    ")",
                )
                .join(", ") || "—"}
            </p>
            <div className="tableWrap">
              <table aria-label={s.team + " innings bowling"}>
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th>O</th>
                    <th>R</th>
                    <th>W</th>
                    <th>Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {[...new Set(f.map((b) => b.bowler))].map((name) => {
                    const a = f.filter((b) => b.bowler === name),
                      r = a.reduce((r, b) => r + b.runs, 0),
                      l = a.filter((b) => b.legal).length;
                    return (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{overs(l)}</td>
                        <td>{r}</td>
                        <td>{a.filter((b) => b.wicket).length}</td>
                        <td>{rate(6 * r, l)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
