import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:8897";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const sockets = [],
    errors = [];
  page.on("websocket", (s) => sockets.push(s.url()));
  page.on("pageerror", (e) => errors.push(e.message));
  const live = page.locator(".hero small").filter({ hasText: "Live" }).first();
  await page.goto(origin);
  await live.waitFor();
  const read = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("score")));
  await page.context().setOffline(true);
  await page.locator(".offline").filter({ hasText: "Offline" }).waitFor();
  const cursor = (await read()).match.seq;
  await new Promise((r) => setTimeout(r, 5400));
  const server = await (
    await fetch(origin + "/api/matches/demo/snapshot")
  ).json();
  assert(server.match.seq > cursor);
  const refreshed = page.waitForResponse(
    (r) => r.url().endsWith("/updates") && r.status() === 200,
  );
  await page.context().setOffline(false);
  await live.waitFor();
  await refreshed;
  const latest = await read();
  assert.equal(
    Number(new URL(sockets.at(-1)).searchParams.get("since")),
    cursor,
  );
  assert(latest.match.seq >= server.match.seq);
  assert.deepEqual(
    latest.balls.filter((b) => b.seq <= server.match.seq),
    server.balls,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Chrome went offline at",
    cursor,
    "resumed through",
    latest.match.seq,
    "and refreshed extras",
  );
} finally {
  await browser.close();
}
