// End-to-end walk of the Rahim sample flow on a phone-sized window. Not part of `pnpm test`.
// Start the app first, for example: pnpm --filter @mt/paytrail exec next dev -p 3421
// Run: BASE=http://localhost:3421 OUT=/some/folder node apps/paytrail/test/e2e/rahim-flow.e2e.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const BASE = process.env.BASE ?? "http://localhost:3421";
const OUT = process.env.OUT ?? join(process.cwd(), "e2e-out");
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: "block" });
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

const shot = async (name, full = false) => page.screenshot({ path: join(OUT, `${name}.png`), fullPage: full });
const t0 = Date.now();

await page.goto(BASE + "/");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector(".msg.bot");
await shot("01-chat-start");

// STATE=<file>: reuse a record saved by an earlier live run (no model calls). Without it, the run reads the
// Rahim sample set through the real route handlers and saves the record to OUT/state.json.
const STATE = process.env.STATE;
if (STATE && existsSync(STATE)) {
  const saved = readFileSync(STATE, "utf8");
  await page.evaluate((v) => localStorage.setItem("paytrail.record.v1", v), saved);
  await page.reload();
  await page.waitForSelector(".result-msg .verdict");
} else {
  await page.getByRole("button", { name: "Sample data" }).click();
  await page.waitForSelector(".drawer");
  await shot("02-sample-drawer");
  await page.locator(".sample-set").first().getByRole("button", { name: "Send all 4" }).click();
  await page.waitForSelector(".result-msg .verdict", { timeout: 300_000 });
  await page.waitForTimeout(600);
  await shot("03-chat-result", true);
  writeFileSync(join(OUT, "state.json"), await page.evaluate(() => localStorage.getItem("paytrail.record.v1")));
}
const numbers = await page.evaluate(() => {
  const trio = [...document.querySelectorAll(".result-msg .trio .money")].map((e) => e.textContent);
  return { verdict: document.querySelector(".verdict-title")?.textContent, big: document.querySelector(".result-msg .money-xl")?.textContent, trio };
});

await page.goto(BASE + "/pay-card");
await page.waitForSelector(".panel-body .paycard");
await shot("04-pay-card", true);

await page.goto(BASE + "/hours");
await page.waitForSelector(".panel-body .cal");
await shot("05-hours", true);

await page.goto(BASE + "/payday");
await page.waitForSelector(".panel-body .calc");
await shot("06-payday", true);
await page.locator(".panel-body .calc button").nth(1).click();
await page.waitForSelector(".sheet .rule");
await shot("07-rule-sheet");
await page.getByRole("button", { name: "Close" }).click();

await page.getByRole("button", { name: "বাংলা" }).click();
await page.waitForTimeout(400);
await shot("08-payday-bengali", true);
const bengali = await page.evaluate(() => [...document.querySelectorAll(".explain-lines li")].map((li) => li.textContent));
const audio = await page.evaluate(() => document.querySelector(".no-audio")?.textContent ?? (document.querySelector(".listen") ? "listen button shown" : "none"));

await page.goto(BASE + "/");
await page.waitForSelector(".result-msg");
await page.locator(".result-msg").scrollIntoViewIfNeeded();
await shot("09-chat-bengali");

await page.getByRole("button", { name: "English" }).click();
await page.goto(BASE + "/claim");
await page.waitForSelector(".panel-body .pack");
await shot("10-claim", true);
await page.emulateMedia({ media: "print" });
await page.pdf({ path: join(OUT, "claim-pack.pdf"), format: "A4", printBackground: true });
await page.emulateMedia({ media: "screen" });
const countdown = await page.locator(".count-t").first().textContent();

await page.setViewportSize({ width: 1366, height: 860 });
await page.goto(BASE + "/payday");
await page.waitForSelector(".panel-body .calc");
await shot("11-desktop");

const report = { ms: Date.now() - t0, numbers, countdown, bengali, audio, problems };
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
