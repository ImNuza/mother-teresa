// End-to-end walk with real model calls. Not part of `pnpm test`.
// Usage: BASE=http://localhost:3423 OUT=/path/to/shots node apps/fairscreen/test/e2e/walk.mjs
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3423";
const OUT = process.env.OUT ?? "./shots";
const STEPS = (process.env.STEPS ?? "demo,pairs,fixes,edit,report,history,stop,byo,evidence,mobile").split(",");
fs.mkdirSync(OUT, { recursive: true });

// A persistent profile keeps IndexedDB between walks, so later steps can reopen a run (RUN_URL).
const ctx = await chromium.launchPersistentContext(process.env.PROFILE ?? `${OUT}/profile`, { channel: "chrome", headless: true, serviceWorkers: "block", viewport: { width: 1440, height: 900 } });
const browser = ctx;
const page = ctx.pages()[0] ?? (await ctx.newPage());
// Drop cached CSS and scripts from earlier walks, so the page shows the current code.
await (await ctx.newCDPSession(page)).send("Network.clearBrowserCache");
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name, full = true) => {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  console.log("shot", name);
};
const waitIdle = async (timeout = 240_000) => {
  await page.waitForFunction(() => !document.querySelector(".live.is-running"), null, { timeout, polling: 500 });
};
const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ");

let runUrl = process.env.RUN_URL ?? "";

if (STEPS.includes("demo")) {
  await page.goto(BASE + "/");
  await page.waitForSelector("text=Run the quick demo");
  await page.waitForFunction(() => !document.querySelector(".intro-actions button")?.hasAttribute("disabled"));
  await shot("01-setup-desktop");
  const t0 = Date.now();
  await page.click("text=Run the quick demo");
  await page.waitForURL(/\/run\//);
  runUrl = page.url();
  await page.waitForSelector(".live.is-running", { timeout: 15_000 });
  await page.waitForTimeout(6000);
  await shot("02-live-desktop", false);
  await waitIdle();
  console.log("demo seconds", Math.round((Date.now() - t0) / 1000));
  await page.waitForTimeout(800);
  await shot("03-results-desktop");
  console.log("live:", await text(".live-cost").catch(() => "none"));
  for (const s of await page.locator(".sentence").allInnerTexts()) console.log("SENTENCE", s);
}

if (STEPS.includes("pairs")) {
  await page.goto(runUrl);
  await page.click("text=Show me the pairs");
  await page.waitForSelector(".pair");
  await shot("04-pairs-desktop");
  await page.goBack();
}

if (STEPS.includes("fixes")) {
  await page.goto(runUrl);
  await page.click("text=/Run all three fixes/");
  await page.waitForSelector(".live.is-running", { timeout: 15_000 });
  await waitIdle();
  await page.waitForTimeout(800);
  await page.locator(".compare").scrollIntoViewIfNeeded();
  await shot("05-fixes-desktop");
  for (const s of await page.locator(".compare .ichart-row").allInnerTexts()) console.log("FIXROW", s.replace(/\s+/g, " "));
}

if (STEPS.includes("edit")) {
  await page.goto(runUrl);
  const ta = page.locator(".fix-card textarea").first();
  const v = await ta.inputValue();
  await ta.fill(v.replace("We are a young and dynamic team and we want people who fit our culture, have high energy and will stay with us for the long term. ", ""));
  await page.click("text=/Test again on the same CVs/");
  await page.waitForSelector(".live.is-running", { timeout: 15_000 });
  await waitIdle();
  await page.waitForTimeout(800);
  for (const s of await page.locator(".compare .ichart-row").allInnerTexts()) console.log("EDITROW", s.replace(/\s+/g, " "));
  await shot("06-edit-desktop");
}

if (STEPS.includes("report")) {
  await page.goto(runUrl + "/report");
  await page.waitForSelector(".report");
  await shot("07-report-desktop");
  await page.emulateMedia({ media: "print" });
  await shot("07b-report-print");
  await page.pdf({ path: `${OUT}/report.pdf`, format: "A4", printBackground: true, preferCSSPageSize: true });
  const pdf = fs.readFileSync(`${OUT}/report.pdf`, "latin1");
  console.log("pdf pages", (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length);
  await page.emulateMedia({ media: "screen" });
}

if (STEPS.includes("history")) {
  await page.goto(BASE + "/history");
  await page.reload();
  await page.waitForSelector(".hist");
  await shot("08-history-desktop");
}

if (STEPS.includes("stop")) {
  await page.goto(BASE + "/");
  await page.waitForFunction(() => !document.querySelector(".plan-card .btn")?.hasAttribute("disabled"));
  await page.click("text=Start the test");
  await page.waitForURL(/\/run\//);
  await page.waitForSelector(".live.is-running", { timeout: 15_000 });
  await page.waitForFunction(() => /^[1-9]\d* of/.test(document.querySelector(".live-count")?.textContent ?? ""), null, { timeout: 60_000 });
  await page.click("text=Stop the run");
  await waitIdle(30_000);
  const after = await text(".live");
  await page.waitForTimeout(4000);
  const later = await text(".live");
  console.log("STOP", after, "|", later);
  await shot("09-stopped-desktop", false);
}

if (STEPS.includes("byo")) {
  await page.goto(BASE + "/byo");
  await page.click("text=Use a sample CV (fictional)");
  await page.click("text=Nationality");
  await page.waitForSelector(".sbs");
  await shot("10-byo-setup-desktop");
  await page.click("text=Score both versions");
  await page.waitForURL(/\/run\//);
  await page.waitForSelector(".live.is-running", { timeout: 15_000 });
  await waitIdle();
  await page.waitForTimeout(800);
  await shot("11-byo-result-desktop");
}

if (STEPS.includes("evidence")) {
  await page.goto(BASE + "/evidence");
  await shot("12-evidence-desktop");
}

if (STEPS.includes("mobile")) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + "/");
  await page.waitForSelector("text=Run the quick demo");
  await shot("20-setup-mobile");
  await page.goto(runUrl);
  await page.waitForSelector(".attr-block");
  await shot("21-results-mobile");
  await page.click("text=Show me the pairs");
  await page.waitForSelector(".pair");
  await shot("22-pairs-mobile");
  await page.goto(runUrl + "/report");
  await page.waitForSelector(".report");
  await shot("23-report-mobile");
  await page.goto(BASE + "/history");
  await page.waitForSelector(".hist");
  await shot("24-history-mobile");
}

console.log("RUN_URL", runUrl);
console.log("CONSOLE_ERRORS", JSON.stringify(errors));
await browser.close();
