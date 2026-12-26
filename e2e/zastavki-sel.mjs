// Заставки сёл (правила, п. 6 и п. 7): у каждого села, для которого есть файл заставки, она видна на его странице.
// Файлы: src/assets/villages/<имя>-1920.webp и -780.webp (из docs/zadaniya/shapki/<имя>.png) → id села в village-heroes.ts.
// Страница села открывается как у человека: поиск на карте («Селения») → карточка села → ссылка на страницу.
// node e2e/zastavki-sel.mjs http://localhost:4419 [папка для скриншотов]
import { chromium } from "playwright";
import fs from "fs";

const base = (process.argv[2] ?? "http://localhost:4419").replace(/\/$/, "");
const shots = process.argv[3];
if (shots) fs.mkdirSync(shots, { recursive: true });
const errors = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) errors.push(msg); };

// 1. Файлы заставок → id сёл.
const heroesTs = fs.readFileSync("src/data/village-heroes.ts", "utf8");
const imports = Object.fromEntries([...heroesTs.matchAll(/import (\w+) from "@\/assets\/villages\/([\w-]+)\.webp"/g)].map((m) => [m[1], m[2]]));
const heroes = [...heroesTs.matchAll(/"([0-9a-f-]{36})": \{ wide: (\w+), narrow: (\w+)/g)].map((m) => ({ id: m[1], wide: imports[m[2]], narrow: imports[m[3]] }));
const villages = JSON.parse(fs.readFileSync("src/data/sela-shapki.json", "utf8")).villages;
const stems = new Set(fs.readdirSync("src/assets/villages").filter((f) => /-(1920|780)\.webp$/.test(f)).map((f) => f.replace(/-(1920|780)\.webp$/, "")));
// Исходники владельца (папка не в git): если она есть, у каждого png должна быть своя заставка на сайте.
const SRC = "docs/zadaniya/shapki";
if (fs.existsSync(SRC)) for (const f of fs.readdirSync(SRC).filter((f) => f.endsWith(".png"))) stems.add(f.replace(/\.png$/, ""));
for (const stem of stems) {
  ok(fs.existsSync(`src/assets/villages/${stem}-1920.webp`) && fs.existsSync(`src/assets/villages/${stem}-780.webp`), `заставка ${stem}: есть webp 1920 и 780`);
  ok(heroes.some((h) => h.wide === `${stem}-1920` && h.narrow === `${stem}-780`), `заставка ${stem}: привязана к селу по id`);
}
for (const h of heroes) ok(Boolean(villages[h.id]), `${h.wide}: id ${h.id} есть в sela-shapki.json (запустить scripts/sela/shapki.py)`);

// 2. Живая страница каждого села с заставкой, 1440 и 390.
const b = await chromium.launch();
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const p = await b.newPage({ viewport: { width, height } });
  const js = []; p.on("pageerror", (e) => js.push(e.message.slice(0, 120)));
  for (const h of heroes) {
    const v = villages[h.id];
    if (!v) continue;
    await p.goto(`${base}/?mode=settlements`, { waitUntil: "networkidle" });
    const input = p.locator(".map-search-panel input[role=combobox]");
    await input.click(); await input.fill(v.name.toLowerCase()); await p.waitForTimeout(600);
    const exact = new RegExp(`^\\s*${v.name}\\s*селение`);
    const option = p.locator(".surname-suggest-list [role=option]").filter({ hasText: exact }).first();
    if (!(await option.isVisible().catch(() => false))) { ok(false, `${width}: ${v.name}: нет подсказки «селение» на карте`); continue; }
    await option.click(); await p.waitForTimeout(1200);
    const link = p.locator(".map-bottom-sheet a.family-path-link[href^='/village/']").first();
    if (!(await link.isVisible().catch(() => false))) { ok(false, `${width}: ${v.name}: в карточке села нет ссылки на страницу`); continue; }
    await link.click();
    await p.waitForURL(/\/village\//, { timeout: 15000 }).catch(() => {});
    await p.waitForLoadState("networkidle");
    // Страница села после перехода с карты рисуется не сразу: ждём саму заставку, а не фиксированную паузу.
    await p.waitForSelector(".landscape-hero img", { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(300);
    const img = await p.evaluate(() => {
      const i = document.querySelector(".landscape-hero img");
      if (!i) return null;
      const r = i.getBoundingClientRect();
      return { src: i.currentSrc, w: i.naturalWidth, h: Math.round(r.height), title: document.querySelector(".landscape-hero h1")?.textContent };
    });
    const want = width > 600 ? h.wide : h.narrow;
    const slug = decodeURIComponent(new URL(p.url()).pathname.replace("/village/", ""));
    ok(Boolean(img && img.src.includes(`/${want}-`) && img.w > 0 && img.h > 100), `${width}: ${v.name} (${slug}, «${img?.title}»): заставка ${want}${img ? "" : " не найдена"}${img && !img.src.includes(`/${want}-`) ? `, а показано ${img.src.split("/").pop()}` : ""}`);
    ok(!/по фото/i.test(await p.locator(".landscape-hero").innerText()), `${width}: ${v.name}: без подписи «по фото»`);
    if (shots) await p.screenshot({ path: `${shots}/${h.wide.replace(/-1920$/, "")}-${width}.png` });
  }
  ok(js.length === 0, `${width}: ошибок JavaScript нет${js.length ? ": " + js.join(" | ") : ""}`);
  await p.close();
}
await b.close();
console.log(errors.length ? `\nНЕ ПРОШЛО: ${errors.length}` : "\nВсе заставки на месте");
process.exit(errors.length ? 1 : 0);
