// Browser check of /desk and /project (playwright-core with the installed Chrome). Not a unit test.
// node scripts/desk/e2e-shots.mjs <baseUrl> <outDir>
import { chromium } from "playwright-core";
const base = process.argv[2] ?? "http://localhost:3422";
const out = process.argv[3] ?? ".";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
for (const vp of [{ width: 1440, height: 900, tag: "desk" }, { width: 390, height: 844, tag: "phone" }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${vp.tag} console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${vp.tag} pageerror: ${e.message}`));
  await page.goto(`${base}/desk`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Load recorded run" }).click();
  await page.waitForSelector(".d-table tbody tr");
  await page.screenshot({ path: `${out}/${vp.tag}-desk.png`, fullPage: false });
  await page.screenshot({ path: `${out}/${vp.tag}-desk-full.png`, fullPage: true });
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const d = await dl;
  await d.saveAs(`${out}/${vp.tag}-export.csv`);
  await page.locator(".d-table tbody tr.st-needs_check").first().click();
  await page.waitForSelector(".wp");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${vp.tag}-worker.png` });
  // Edit one amber field and see the row recompute.
  const amber = page.locator(".wp tr.fs-check input").first();
  if (await amber.count()) {
    const v = await amber.inputValue();
    await amber.fill(v || "0");
    await amber.press("Enter");
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: `${out}/${vp.tag}-worker-edited.png` });
  await page.getByRole("button", { name: "Close" }).click();
  await page.goto(`${base}/project`, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${out}/${vp.tag}-project-nov.png`, fullPage: false });
  await page.locator('.p-ticks button', { hasText: "Oct" }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${vp.tag}-project-oct.png`, fullPage: false });
  await page.locator('input[type="range"]').fill("2");
  await page.locator(".p-table tbody tr.lv-row-red").first().click();
  await page.waitForSelector(".p-panel");
  await page.screenshot({ path: `${out}/${vp.tag}-project-detail.png` });
  await page.locator(".p-panel").evaluate((el) => el.scrollTo(0, 900));
  await page.screenshot({ path: `${out}/${vp.tag}-project-detail2.png` });
  await ctx.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no console errors");
