// Полная проверка живого сайта перед запуском (задание 9.12, п. 4): гостем, 1440 и 390.
// node e2e/gotovnost.mjs <сайт> <папка снимков> <фамилии через запятую> <сёла через запятую>
// Ищет: ошибки JavaScript, ответы 4xx/5xx, пустые блоки, длинное тире в интерфейсе, [заглушки], чужие фамилии в анонсе.
import { chromium } from "playwright";
import fs from "node:fs";
const [H = "https://www.ossetia.live", OUT, famList = "", vilList = ""] = process.argv.slice(2);
const families = famList.split(",").filter(Boolean);
const villages = vilList.split(",").filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const report = [];
const QUOTES = ".surname-citation, blockquote, .lineage-evidence, .rodo-sources, .source-quote, q";
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  ctx.setDefaultTimeout(20000);
  await ctx.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
  const p = await ctx.newPage();
  let errs = [], bad = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push("console: " + m.text().slice(0, 160)));
  p.on("response", (r) => r.status() >= 400 && !/google|vercel-insights|analytics|favicon/.test(r.url()) && bad.push(`${r.status()} ${r.url().slice(0, 140)}`));
  const check = async (name, url, extra) => {
    errs = []; bad = [];
    const t0 = Date.now();
    let status = 0;
    try { status = (await p.goto(url, { waitUntil: "networkidle", timeout: 45000 }))?.status() ?? 0; } catch (e) { errs.push("goto: " + e.message.slice(0, 100)); }
    await p.waitForTimeout(1200);
    const ms = Date.now() - t0;
    // текст интерфейса без цитат из источников (цитаты не трогаем)
    const ui = await p.evaluate((sel) => {
      const main = document.querySelector("main") ?? document.body;
      const clone = main.cloneNode(true);
      clone.querySelectorAll(sel).forEach((n) => n.remove());
      return clone.innerText;
    }, QUOTES).catch(() => "");
    const issues = [];
    if (/—/.test(ui)) issues.push("длинное тире: " + (ui.match(/.{0,40}—.{0,40}/)?.[0] ?? "").replace(/\n/g, " "));
    if (/\[[^\]\n]{1,30}\]/.test(ui)) issues.push("заглушка: " + ui.match(/\[[^\]\n]{1,30}\]/)[0]);
    if (/undefined|null|NaN/.test(ui)) issues.push("undefined/null в тексте: " + (ui.match(/.{0,30}(undefined|null|NaN).{0,30}/)?.[0] ?? ""));
    if (ui.trim().length < 40) issues.push("пустая страница");
    const empties = await p.$$eval("main section, main .app-list", (els) => els.filter((e) => e.innerText.trim().length === 0 && e.getBoundingClientRect().height > 0).length).catch(() => 0);
    if (empties) issues.push(`пустых блоков: ${empties}`);
    if (extra) issues.push(...(await extra()));
    await p.screenshot({ path: `${OUT}/${name.replace(/[\/?=]/g, "_")}-${w}.png`, fullPage: false });
    report.push({ w, name, url: p.url(), status, ms, errs: [...errs], bad: [...bad], issues });
  };
  await check("glavnaya", `${H}/`, async () => {
    const out = [];
    const canvas = await p.locator("canvas").count();
    if (!canvas) out.push("карта: нет canvas");
    return out;
  });
  await check("katalog", `${H}/catalog`);
  await check("istoriya", `${H}/stories`);
  await check("auth", `${H}/auth`);
  await check("register", `${H}/register`);
  for (const f of families) {
    for (const tab of ["overview", "tree", "villages", "sources"]) {
      await check(`f-${f}-${tab}`, `${H}/surname/${encodeURIComponent(f)}?tab=${tab}`, async () => {
        if (tab !== "overview") return [];
        // чужие фамилии в анонсе: каждая фамилия анонса должна быть на схеме родословной
        const teaser = await p.locator(".rodo-teaser").first().innerText().catch(() => "");
        return teaser && !teaser.includes(f.replace(/ы$|и$/, "")) && /Родственные|сын|Братья/.test(teaser) ? [`анонс без своей фамилии: ${teaser.slice(0, 120)}`] : [];
      });
    }
  }
  for (const v of villages) {
    for (const tab of ["overview", "history", "families", "sources"]) await check(`v-${v}-${tab}`, `${H}/village/${encodeURIComponent(v)}?tab=${tab}`);
  }
  await ctx.close();
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
await b.close();
const problems = report.filter((r) => r.errs.length || r.bad.length || r.issues.length || (r.status && r.status >= 400));
console.log(`страниц ${report.length}, с замечаниями ${problems.length}`);
for (const r of problems) console.log(`${r.w}\t${r.name}\t${r.status}\t${[...r.errs, ...r.bad, ...r.issues].join(" ; ").slice(0, 400)}`);
