import { chromium } from "playwright";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { approved } from "./chat.ts";
const origin = "http://127.0.0.1:8897";
const base = origin + "/api/matches/demo";
const post = (path, body, token) =>
  fetch(origin + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
const fan = {
  email: "chat@example.invalid",
  password: crypto.randomUUID(),
  name: "Anika",
};
const { token } = await (await post("/api/auth/signup", fan)).json();
const second = (
  await (
    await post("/api/auth/login", { email: fan.email, password: fan.password })
  ).json()
).token;
const send = (text, key = token) =>
  post("/api/matches/demo/chat", { text }, key);
const ws = new WebSocket("ws://127.0.0.1:8897/ws?matchId=demo&since=50");
const messages = [];
ws.on("message", (raw) => {
  const m = JSON.parse(raw);
  if (m.type === "chat") messages.push(m.message);
});
await once(ws, "open");
assert.equal((await send("Hi", "bad")).status, 401);
assert.equal((await send("  ")).status, 400);
assert.equal((await send("<b>Hi</b>")).status, 400);
assert.equal(
  (await post("/api/matches/other/chat", { text: "Hi" }, token)).status,
  404,
);
const cases = [
  "  Lovely shot  ",
  "What a catch",
  "Come on India",
  "Great batting",
  "Nice six",
  "Well played",
];
const results = await Promise.all(
  cases.map((text, i) => send(text, i % 2 ? token : second)),
);
console.log(
  "Parallel responses",
  results.map((r) => r.status),
);
assert.equal(results.filter((r) => r.ok).length, 5);
const limit = results.find((r) => r.status === 429);
assert(Number(limit.headers.get("Retry-After")) > 0);
await wait(100);
assert.equal(messages.length, 5);
const replay = async () => (await (await fetch(base + "/updates")).json()).chat;
assert.deepEqual(await replay(), messages);
assert(messages.every((m) => m.text === m.text.trim()));
await wait(10050);
assert.equal((await send("Lovely shot")).status, 200);
assert.equal((await send("You are an idiot")).status, 422);
assert.equal((await replay()).length, 6);
assert.equal(
  await approved(
    {
      AI: {
        run: async () => ({ choices: [{ message: { content: "abuse" } }] }),
      },
    },
    "Sample",
  ),
  false,
);
await assert.rejects(
  approved({ AI: { run: () => new Promise(() => {}) } }, "Hello", 20),
  /timeout/,
);
await assert.rejects(approved({}, "Hello"), /unavailable/);
ws.close();
console.log(
  "Auth, validation, isolation, recovery, moderation, timeout, WS and D1 passed",
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
  page.setDefaultTimeout(6000);
  await page.goto(origin);
  await page.locator(".hero small").filter({ hasText: "Live" }).waitFor();
  await page.locator("footer button").last().click();
  const input = page.getByLabel("Chat message");
  await input.fill("You idiot");
  await page.getByLabel("Send message").click();
  await page.locator("[name=email]").fill(fan.email);
  await page.locator("[name=password]").fill(fan.password);
  await page.locator("dialog form button").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.getByLabel("Send message").click();
  await page.locator(".chatError").waitFor();
  assert.equal(await input.inputValue(), "You idiot");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.screenshot({ path: "../../.tools/chat-" + width + ".png" });
  }
  console.log("Login draft and private moderation feedback passed");
} finally {
  await browser.close();
}
