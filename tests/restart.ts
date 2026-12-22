import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  DB_PATH: mkdtempSync(join(tmpdir(), "krik-test-")),
  MODEL_PATH: "missing",
  PORT: "3186",
};
const base = "http://127.0.0.1:3186/api/";
let child: ReturnType<typeof spawn>;
async function start() {
  child = spawn(process.execPath, ["server/index.ts"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await once(child.stdout!, "data");
  assert(String(line).includes("ready"));
}
async function stop() {
  const exit = once(child, "exit");
  child.kill("SIGTERM");
  await exit;
}
let token = "";
async function call(path: string, body?: unknown) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      authorization: "Bearer " + token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(r.status, 200, path);
  return r.json();
}
const user = {
  email: "admin@example.test",
  name: "Host",
  password: crypto.randomUUID(),
};
await start();
try {
  await call("auth/signup", user);
  await new Promise((r) => setTimeout(r, 3000));
  const [before] = await call("matches");
  await stop();
  execFileSync(process.execPath, ["server/admin.ts", user.email], { env });
  await start();
  token = (await call("auth/login", user)).token;
  const ball = await call("matches/demo/simulate", {});
  assert(ball.seq > before.seq);
  const [s] = await call("matches");
  const response = await Promise.all(
    Array.from({ length: 8 }, () =>
      fetch(base + "matches/demo/predictions", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify({ ...s.prediction, bucket: "0-5" }),
      }),
    ),
  );
  assert.equal(response.filter((r) => r.status === 200).length, 1);
  assert.equal(response.filter((r) => r.status === 409).length, 7);
  for (let n = 0; n < 18; n++) await call("matches/demo/simulate", {});
  const [p] = await call("matches/demo/predictions");
  assert([0, 3, 10].includes(p.points));
  const [rank] = await call("matches/demo/leaderboard");
  assert.equal(rank.points, p.points);
  console.log("Restart, admin, 8-way prediction race and settlement passed");
} finally {
  if (child!.exitCode === null) await stop();
}
