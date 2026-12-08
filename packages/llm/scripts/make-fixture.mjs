// One-off: render the sample bank SMS fixture with the installed Google Chrome.
// Run: node packages/llm/scripts/make-fixture.mjs (needs playwright-core from apps/paytrail).
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(here, "../../../apps/paytrail/package.json"));
const { chromium } = require("playwright-core");
const html = `<!doctype html><html><body style="margin:0;background:#e9e9ee;font-family:-apple-system,Helvetica,Arial,sans-serif">
<div style="width:720px;padding:40px">
<div style="color:#666;font-size:22px;text-align:center;margin-bottom:18px">SAMPLE DATA - Messages - Today 09:14</div>
<div style="background:#fff;border-radius:28px;padding:28px 32px;font-size:30px;line-height:1.4;color:#111">
DBX Bank: Your a/c ending 4821 was credited with SGD 1,384.60 on 07/03/2026 via GIRO from HARBOURLINE MARINE PTE LTD. Ref SAL0226.
If you did not expect this, call 1800 000 0000.
</div></div></body></html>`;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 420 } });
await page.setContent(html);
await page.screenshot({ path: path.join(here, "../fixtures/sample-bank-sms.png"), fullPage: true });
await browser.close();
console.log("wrote fixtures/sample-bank-sms.png");
