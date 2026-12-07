// Все файлы сборки, на которые ссылаются страницы, отдаются 200, стили на месте (1440 и 390).
//   node e2e/fayly-sborki.mjs http://localhost:5320   или   https://www.ossetia.live
import { chromium } from "playwright";
const B = process.argv[2];
const pages = ["/", "/catalog", "/stories", "/surname/%D0%A1%D1%83%D0%B0%D0%BD%D0%BE%D0%B2%D1%8B", "/about", "/auth"];
const b = await chromium.launch();
let bad = 0;
for (const width of [1440, 390]) for (const pg of pages) {
  const ctx = await b.newContext({ viewport: { width, height: 844 } }); const p = await ctx.newPage();
  const fails = []; let n = 0; const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 80)));
  p.on("response", (r) => { if (r.url().includes("/assets/")) { n++; if (r.status() !== 200) fails.push(`${r.status()} ${r.url().split("/").pop()}`); } });
  const html = await (await fetch(B + pg)).text();
  const refs = [...new Set(html.match(/\/assets\/[^"'\s)]+/g) ?? [])];
  for (const r of refs) { const s = (await fetch(B + r)).status; if (s !== 200) fails.push(`html ${s} ${r}`); }
  await p.goto(B + pg, { waitUntil: "networkidle" });
  const styled = await p.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Manrope") || [...document.styleSheets].some((s) => s.href?.includes("/assets/styles")));
  const ok = !fails.length && styled && !errs.length;
  if (!ok) bad++;
  console.log(ok ? "OK  " : "FAIL", width, pg, `ссылок в HTML ${refs.length}, загружено ${n}, стили ${styled}`, fails.join(", "), errs.join(" | "));
  await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
