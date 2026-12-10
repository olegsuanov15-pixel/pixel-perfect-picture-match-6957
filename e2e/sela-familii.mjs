// Вкладка «Селения» у 20 фамилий: все названия сёл на вкладке (для сравнения до и после) и снимки.
// node e2e/sela-familii.mjs САЙТ ФАЙЛ.json [папка снимков]
import { chromium } from "playwright";
import fs from "fs";
const [base, out, shots, listFile] = process.argv.slice(2);
export const FAMILIES = ["Суановы", "Кулаевы", "Кадзаевы", "Абаевы", "Цаллаговы", "Караевы", "Кабисовы", "Хетагуровы", "Елоевы", "Басаевы", "Гусовы", "Дзуцевы", "Тотровы", "Сокаевы", "Цаликовы", "Тугановы", "Баскаевы", "Хубаевы", "Бутаевы", "Тхостовы"];
const b = await chromium.launch();
const res = {};
const errs = [];
for (const width of shots ? [1440, 390] : [1440]) {
  const p = await (await b.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } })).newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  const list = listFile ? JSON.parse(fs.readFileSync(listFile, "utf8")) : FAMILIES;
  for (const name of list) {
    await p.goto(`${base}/surname/${encodeURIComponent(name.toLowerCase())}?tab=villages`, { waitUntil: "networkidle" });
    await p.waitForTimeout(600);
    const sec = p.locator("main .surname-section").first();
    const text = (await p.locator("main .surname-villages").innerText().catch(() => "")).trim();
    const names = await p.locator("main .surname-section .list-copy strong, main .surname-section .village-step-name").allInnerTexts();
    if (width === 1440) res[name] = { names: [...new Set(names.map((n) => n.replace(/\s*(покинуто|на грани вымирания)\s*$/, "").trim()))], text };
    if (shots && (listFile || ["Суановы", "Кулаевы", "Кадзаевы"].includes(name))) await p.screenshot({ path: `${shots}/sela-${name}-${width}.png`, fullPage: true });
  }
}
await b.close();
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log("сохранено", Object.keys(res).length, "фамилий", errs.length ? "ОШИБКИ " + errs.join("; ") : "ошибок JavaScript нет");
