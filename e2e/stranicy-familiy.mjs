// Снимки страниц фамилий после записи пачки: анонс, версии, ошибки JavaScript.
// node e2e/stranicy-familiy.mjs <сайт> <метка> slug1,slug2,...   → строки в stdout, снимки в ~/Desktop/ironkarta-intro/
// Последняя строка: «ОШИБКИ_JS n». n > 0 — остановка конвейера (pravila, п. 7).
import { chromium } from "playwright";
const [H, tag = "nabor", list = ""] = process.argv.slice(2);
const OUT = process.env.HOME + "/Desktop/ironkarta-intro";
const slugs = list.split(",").filter(Boolean);
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let total = 0;
// сеть иногда рвётся: одна повторная попытка с бо́льшим ожиданием
const go = async (p, url) => {
  try { await p.goto(url, { waitUntil: "networkidle", timeout: 30000 }); }
  catch { await p.goto(url, { waitUntil: "networkidle", timeout: 60000 }); }
};
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); ctx.setDefaultTimeout(15000);
  await ctx.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message.slice(0, 150)));
  for (const slug of slugs) {
    await go(p, `${H}/surname/${slug}?tab=overview`); await p.waitForTimeout(1000);
    const teaser = (await p.locator(".rodo-teaser").first().innerText().catch(() => "нет анонса")).replace(/\n+/g, " | ");
    await p.screenshot({ path: `${OUT}/${tag}-${slug}-obzor-${w}.png`, fullPage: true });
    await go(p, `${H}/surname/${slug}?tab=tree`); await p.waitForTimeout(1500);
    const versions = (await p.locator(".rodo-versions").innerText().catch(() => "")).replace(/\n+/g, " / ");
    await p.screenshot({ path: `${OUT}/${tag}-${slug}-rod-${w}.png`, fullPage: w < 500 });
    if (w === 1440) console.log(`${slug}\t${teaser.slice(0, 400)}\t${versions}`);
  }
  if (errs.length) console.log(`${w} ошибки: ${JSON.stringify(errs)}`);
  total += errs.length; await ctx.close();
}
await b.close();
console.log(`ОШИБКИ_JS ${total}`);
