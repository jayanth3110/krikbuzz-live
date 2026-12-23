import assert from "node:assert/strict";
import { chromium } from "playwright";
import { deliver } from "../../server/score.ts";
const origin = process.env.URL_BASE || "http://127.0.0.1:8897";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ serviceWorkers: "block" });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(origin);
  await p.locator(".score").waitFor();
  await p.evaluate(() => document.fonts.ready);
  const hero = await p.locator(".hero").innerText();
  assert.match(hero, /48\/2.*3\.2/s);
  assert.match(hero, /62\/4.*5\.0/s);
  assert.match(hero, /15 runs needed off 10 balls/i);
  assert.match(await p.locator(".metrics").innerText(), /14\.40.*9\.00.*1.*4/s);
  assert.equal(await p.locator("progress").getAttribute("value"), "48");
  assert.equal(await p.locator("progress").getAttribute("max"), "63");
  assert.equal(await p.locator(".delivery").count(), 50);
  const fit = async () =>
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  for (const width of [360, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 850 });
    await fit();
    if (width < 1024) {
      const btn = await p
        .locator(".mobile .choices button")
        .evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().toJSON()),
        );
      assert(btn.every((b) => b.height >= 48 && b.y === btn[0].y));
    }
    if (process.env.CAPTURE && [390, 1440].includes(width))
      await p.screenshot({ path: ".tools/step6-" + width + ".png" });
  }
  await p.evaluate(() => scrollTo(0, 900));
  await p.locator(".strip").waitFor();
  await p.locator(".jump").click();
  await p.locator("nav button").nth(1).click();
  assert.equal(await p.locator(".card table").count(), 4);
  await fit();
  if (process.env.CAPTURE)
    await p.screenshot({ path: ".tools/step6-card.png" });
  await p.setViewportSize({ width: 360, height: 800 });
  await fit();
  const q = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 780 },
  });
  q.setDefaultTimeout(4000);
  q.on("pageerror", (e) => errors.push(e.message));
  const snap = await (
    await fetch(origin + "/api/matches/demo/snapshot")
  ).json();
  const extra = deliver(snap.match, "Wd");
  extra.batter = "LongPlayerName".repeat(4);
  snap.match = extra.score;
  snap.balls.push(extra);
  await q.route("**/hero.png", (r) => r.abort());
  await q.route("**/snapshot", async (r) => {
    await new Promise((done) => setTimeout(done, 600));
    await r.fulfill({ json: snap });
  });
  let socket;
  await q.routeWebSocket("**/ws?*", (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ type: "ready", through: snap.match.seq }));
  });
  await q.goto(origin);
  await q.locator(".skeleton").waitFor();
  await q.locator('.metrics [data-r="Wd"]').waitFor();
  assert.match(await q.locator(".score").innerText(), /49\/2.*3\.2/);
  assert(await q.evaluate(() => document.body.scrollWidth <= innerWidth));
  await q.evaluate(() => scrollTo(0, 900));
  await q.locator(".strip").waitFor();
  const y = await q
    .locator(".delivery")
    .nth(8)
    .evaluate((e) => e.getBoundingClientRect().top);
  socket.send(JSON.stringify(deliver(snap.match, "1")));
  await q.locator(".strip").filter({ hasText: "50/2" }).waitFor();
  assert.equal(
    await q
      .locator(".delivery")
      .nth(8)
      .evaluate((e) => e.getBoundingClientRect().top),
    y,
  );
  await q.context().setOffline(true);
  await q.locator(".offline").filter({ hasText: "Offline" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Layouts, sticky score, scorecard, slow loading, missing artwork, wide, long name, reading position and offline banner passed",
  );
} finally {
  await browser.close();
}
