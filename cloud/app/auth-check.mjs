import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { sign } from "hono/jwt";
import { readFileSync } from "node:fs";
const origin = "http://127.0.0.1:8897/api/";
const state = process.env.STATE_DIR;
assert(state?.includes("/.wrangler/check."));
const sql = (query) =>
  JSON.parse(
    execFileSync(
      "../node_modules/.bin/wrangler",
      [
        "d1",
        "execute",
        "krikbuzz-live",
        "--config",
        "wrangler.json",
        "--local",
        "--persist-to",
        state,
        "--command",
        query,
        "--json",
      ],
      { encoding: "utf8" },
    ),
  )[0].results;
async function post(path, status, data = {}, token) {
  const response = await fetch(origin + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
  assert.equal(response.status, status, path + " returned " + response.status);
  const result = await response.json();
  assert(!JSON.stringify(result).includes("digest"));
  return result;
}
const signup = "auth/signup",
  login = "auth/login",
  simulate = "matches/demo/simulate";
const account = {
  name: "Test Fan",
  email: "fan@example.invalid",
  password: crypto.randomUUID(),
};
const owner = { ...account, email: "owner@example.invalid" };
await post(signup, 400, { ...account, role: "admin" });
await post(signup, 400, { ...account, password: "short" });
const fan = await post(signup, 200, account);
assert.equal(fan.user.role, "fan");
await post(signup, 409, { ...account, email: " FAN@example.invalid " });
const credentials = { email: account.email, password: account.password };
await post(login, 401, { ...credentials, password: "wrong-password" });
assert.deepEqual((await post(login, 200, credentials)).user, fan.user);
const candidate = await post(signup, 200, owner);
assert.equal(candidate.user.role, "fan");
await post(simulate, 401);
await post(simulate, 401, {}, "invalid");
await post(simulate, 403, {}, fan.token);
await post(simulate, 403, {}, candidate.token);
const key = readFileSync(state + "/session.env", "utf8")
  .trim()
  .split("=")[1];
const expired = await sign(
  {
    sub: String(candidate.user.id),
    iss: "krikbuzz-live",
    exp: Math.floor(Date.now() / 1000) - 60,
  },
  key,
  "HS256",
);
await post(simulate, 401, {}, expired);
const [counts] = sql(
  "SELECT count(DISTINCT substr(digest,31,22)) AS salts,count(*) AS n FROM users WHERE email IN ('owner@example.invalid','fan@example.invalid')",
);
assert.equal(counts.n, 2);
assert.equal(counts.salts, 2);
assert(Number.isSafeInteger(candidate.user.id));
const [admin] = sql(
  "UPDATE users SET role='admin' WHERE id=" +
    candidate.user.id +
    " AND email='owner@example.invalid' RETURNING role",
);
assert.equal(admin.role, "admin");
const first = await post(simulate, 200, {}, candidate.token);
assert.equal(first.seq, 51);
const history = await (
  await fetch(origin + "matches/demo/balls?since=50")
).json();
assert.deepEqual(history.balls, [first]);
sql("UPDATE users SET role='fan' WHERE id=" + candidate.user.id);
await post(simulate, 403, {}, candidate.token);
console.log(
  "Signup, salts, duplicate, login, expiry, guest, fan, private owner promotion, committed delivery and demotion passed",
);
