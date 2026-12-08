// Renders the app icons from SVG with the installed Google Chrome (playwright-core). No downloads.
// Run: pnpm --filter @mt/paytrail icons
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "../public/icons");
const BG = "#10202B";
const FG = "#FFB000";

// maskable: the mark stays inside the central 80% safe zone.
function svg(size, maskable) {
  const scale = maskable ? 0.62 : 0.78;
  const r = maskable ? 0 : size * 0.18;
  const fs = size * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="${BG}"/>
  <text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="${fs}" fill="${FG}">P</text>
</svg>`;
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
for (const [name, size, maskable] of [["icon-192.png", 192, false], ["icon-512.png", 512, false], ["icon-maskable-512.png", 512, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(size, maskable)}</body></html>`);
  await page.screenshot({ path: path.join(out, name), omitBackground: !maskable, clip: { x: 0, y: 0, width: size, height: size } });
  console.log("wrote", name);
}
await browser.close();
