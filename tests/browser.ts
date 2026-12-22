import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => console.error(e));
  await page.goto(process.env.URL_BASE || "http://127.0.0.1:3000");
  await page.waitForSelector(".score");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: ".tools/ui" + width + ".png" });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  await page.locator("footer button").nth(1).click();
  await page.waitForSelector("table");
  await page.locator("footer button").first().click();
  await page.locator(".mobile .choices button").first().click();
  await page.waitForSelector("dialog[open]");
  await page.locator(".close").click();
  await page.getByText("Top scorer?").first().click();
  await page.waitForFunction(() =>
    document.querySelector(".ask [role=status]")?.textContent?.includes("runs"),
  );
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector(".score");
  await page.locator("footer button").nth(1).click();
  await page.waitForSelector("table");
  console.log(
    "Responsive views, auth prompt, Ask and offline scorecard passed",
  );
} finally {
  await browser.close();
}
