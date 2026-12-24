import { chromium } from "playwright";
import assert from "node:assert/strict";
import { deliver } from "../../server/score.ts";
const origin = "http://127.0.0.1:8897";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  let ws,
    connected = 0,
    submitted = 0;
  const snap = await (
    await fetch(origin + "/api/matches/demo/snapshot")
  ).json();
  let state = snap.match;
  await page.routeWebSocket("**/ws?*", (socket) => {
    ws = socket;
    connected++;
    socket.send(JSON.stringify({ type: "ready", through: state.seq }));
  });
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/predictions")) submitted++;
  });
  await page.goto(origin);
  const live = page.locator(".hero small").filter({ hasText: "Live" });
  await live.waitFor();
  await page.keyboard.press("Tab");
  assert(
    await page.locator(".skip").evaluate((e) => document.activeElement === e),
  );
  await page.keyboard.press("Enter");
  const pick = page.locator(".mobile .choices button").nth(1);
  await pick.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert(await pick.evaluate((e) => document.activeElement === e));
  await pick.press("Enter");
  await dialog.getByText("New fan?", { exact: false }).click();
  await dialog.locator("[name=name]").fill("Test fan");
  await dialog.locator("[name=email]").fill("test@example.invalid");
  await dialog.locator("[name=password]").fill(crypto.randomUUID());
  await page.screenshot({ path: "../../.tools/signup11.png" });
  await page.keyboard.press("Enter");
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByText(/Tap 6-10/)
    .first()
    .waitFor({ state: "attached" });
  assert.equal(submitted, 0);
  await page.route("**/predictions", async (route) => {
    if (route.request().method() === "POST")
      await route.fulfill({
        status: 409,
        json: { error: "Over closed or already predicted" },
      });
    else await route.continue();
  });
  await pick.press("Enter");
  await page.getByRole("alert").filter({ hasText: "Over closed" }).waitFor();
  await page.getByLabel("Dismiss error").click();
  assert.equal(submitted, 1);
  let release;
  const slow = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/ask", async (route) => {
    await slow;
    await route.fulfill({ json: { answer: "Checked" } });
  });
  await page.getByText("Top scorer?").click();
  await page.getByText("Checking the scorecard…").waitFor();
  const b = deliver(state, "1");
  state = b.score;
  ws.send(JSON.stringify(b));
  await page.locator(".score").filter({ hasText: "49/2" }).waitFor();
  await page.locator("footer button").last().press("Enter");
  const input = page.getByLabel("Chat message");
  await input.fill("Great catch");
  await page.context().setOffline(true);
  await page.locator(".offline").waitFor();
  assert(await page.getByLabel("Send message").isDisabled());
  await page.context().setOffline(false);
  await page.getByLabel("Send message").waitFor();
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Send message"]').disabled,
  );
  assert(connected >= 2);
  assert.equal(await input.inputValue(), "Great catch");
  await page.route("**/chat", (r) =>
    r.fulfill({ status: 401, json: { error: "Sign in required" } }),
  );
  await input.press("Enter");
  await dialog.waitFor();
  assert.equal(await input.inputValue(), "Great catch");
  await dialog.getByText("Continue as guest").click();
  release();
  await page.locator("footer button").first().click();
  await live.waitFor();
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
  }
  await page.evaluate(() => (document.body.style.zoom = "200%"));
  console.log(
    "Zoom overflow",
    await page.evaluate(() =>
      Array.from(document.querySelectorAll("body *"))
        .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 6)
        .map((el) => el.tagName + "." + el.className),
    ),
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "200% zoom overflow",
  );
  assert((await page.locator("nav").ariaSnapshot()).includes("Scorecard"));
  assert.deepEqual(errors, []);
  console.log(
    "Keyboard, focus return, signup draft, 409, slow AI, live update, offline recovery, expired chat session, reduced motion and responsive widths passed",
  );
} finally {
  await browser.close();
}
