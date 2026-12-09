// Скриншоты страниц фамилий (вкладка «Обзор») на 1440 и 390: node e2e/snimki-familiy.mjs <база> <папка> Фамилия...
import { chromium } from "playwright";
const [base, dir, ...names] = process.argv.slice(2);
const browser = await chromium.launch();
const errors = [];
for (const width of [1440, 390]) {
  const page = await browser.newPage({ viewport: { width, height: width > 500 ? 900 : 844 } });
  page.on("pageerror", (e) => errors.push(`${width} ${e.message}`));
  for (const name of names) {
    await page.goto(`${base}/surname/${encodeURIComponent(name)}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
  }
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "без ошибок JS");
