// Выборочная проверка 30 фамилий на живом сайте: 4 вкладки, 1440 и 390, текст и скриншоты.
import { chromium } from "playwright";
import fs from "node:fs";
const H = process.argv[2] ?? "https://www.ossetia.live";
const OUT = process.argv[3];
const slugs = process.argv.slice(4);
const b = await chromium.launch();
const res = {};
for (const w of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 } });
  const p = await ctx.newPage();
  let errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
  p.on("console", (m) => m.type() === "error" && errs.push("console: " + m.text().slice(0, 160)));
  for (const s of slugs) {
    for (const tab of ["overview", "tree", "villages", "sources"]) {
      errs = [];
      const r = await p.goto(`${H}/surname/${s}${tab === "overview" ? "" : `?tab=${tab}`}`, { waitUntil: "networkidle" });
      await p.waitForTimeout(700);
      const text = await p.locator("main").innerText().catch(() => "");
      const svg = await p.locator("main svg text").allInnerTexts().catch(() => []);
      await p.screenshot({ path: `${OUT}/${s}-${tab}-${w}.png`, fullPage: true });
      (res[s] ??= {})[`${tab}-${w}`] = { status: r?.status(), url: p.url(), text, svg, errs };
    }
  }
  await ctx.close();
}
fs.writeFileSync(`${OUT}/texts.json`, JSON.stringify(res, null, 1));
await b.close();
console.log("готово", Object.keys(res).length);
