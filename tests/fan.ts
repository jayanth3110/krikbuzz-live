import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
  p.setDefaultTimeout(45000);
  await p.goto(process.env.URL_BASE || "http://127.0.0.1:3099");
  await p.locator(".account").click();
  await p.getByText("New fan? Create account").click();
  await p.getByLabel("Display name").fill("Example fan");
  await p.getByLabel("Email").fill(Date.now() + "@example.test");
  await p.getByLabel("Password").fill(crypto.randomUUID());
  await p.getByRole("button", { name: "Create account", exact: true }).click();
  await p.getByText("Sign out", { exact: false }).first().waitFor();
  await p.locator(".mobile .choices button").nth(1).click();
  await p.getByText("Prediction saved", { exact: false }).first().waitFor();
  await p.locator("footer button").last().click();
  await p.getByLabel("Chat message").fill("What a shot!");
  await p.getByLabel("Send message").click();
  await p.getByText("What a shot!", { exact: true }).first().waitFor();
  await p.locator("footer button").first().click();
  await p.evaluate(() => scrollTo(0, 420));
  await p.waitForSelector(".strip");
  await p.locator(".jump").click();
  assert.equal(await p.evaluate(() => scrollY), 0);
  console.log("Registration, prediction, chat, compact score and jump passed");
} finally {
  await browser.close();
}
