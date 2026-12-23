import assert from "node:assert/strict";
import { chromium } from "playwright";
import WebSocket from "ws";
const origin = "http://127.0.0.1:8897";
const api = async (path) => (await fetch(origin + "/api/" + path)).json();
assert.deepEqual(await api("health"), { status: "ok" });
const { match, balls } = await api("matches/demo/snapshot");
assert.equal((await api("matches"))[0].lastSeq, 50);
assert.deepEqual(match, balls.at(-1).score);
assert.deepEqual(
  [match.runs, match.wickets, match.legal, match.target],
  [48, 2, 20, 63],
);
assert.deepEqual(
  balls.map((b) => b.seq),
  Array.from({ length: 50 }, (_, i) => i + 1),
);
assert.deepEqual(
  (await api("matches/demo/balls?since=47")).balls,
  balls.slice(-3),
);
assert.deepEqual(await api("matches/demo/balls?since=50"), { balls: [] });
for (const [path, status] of [
  ["demo/balls?since=-1", 400],
  ["unknown/balls", 404],
]) {
  assert.equal((await fetch(origin + "/api/matches/" + path)).status, status);
}
const socket = new WebSocket(
  origin.replace("http", "ws") + "/ws?matchId=demo&since=47",
);
const messages = [];
await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(Error("No ready event")), 5000);
  socket.on("error", reject);
  socket.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "ready") {
      clearTimeout(timeout);
      socket.close();
      resolve();
    } else messages.push(m);
  });
});
assert.deepEqual(messages, balls.slice(-3));
console.log("Health, snapshot, sequence 1–50, HTTP and socket replay passed");
if (process.argv.includes("--browser")) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(origin);
    await page.locator(".hero small").filter({ hasText: "Preview" }).waitFor();
    assert.match(await page.locator(".score").innerText(), /48\/2\s*\(3\.2\)/);
    for (const width of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    }
    const password = crypto.randomUUID();
    const email = "browser@example.invalid";
    const account = page.locator(".account");
    const signedIn = account.filter({ hasText: "Sign out · Browser" });
    const guest = account.filter({ hasText: "Sign in" });
    const form = page.locator("dialog form");
    const submit = async () => {
      await form.locator("[name=email]").fill(email);
      await form.locator("[name=password]").fill(password);
      await form.locator("button").click();
      await signedIn.waitFor();
      assert(
        await page.evaluate(
          () =>
            ![localStorage, sessionStorage].some((s) =>
              JSON.stringify(s).includes("eyJ"),
            ),
        ),
      );
    };
    await page.setViewportSize({ width: 390, height: 850 });
    await guest.click();
    await page.getByText("New fan? Create account").click();
    await form.locator("[name=name]").fill("Browser");
    await submit();
    await signedIn.click();
    await guest.waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    await guest.click();
    await submit();
    await page.reload();
    await guest.waitFor();
    console.log(
      "Mobile signup, logout, desktop login and memory-only session passed",
    );
    assert.deepEqual(errors, []);
    console.log("Chrome preview passed at 360, 390, 768 and 1440px");
  } finally {
    await browser.close();
  }
}
