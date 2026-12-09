// Главная перед выкладкой (правило 7): глобус при открытии, поиск по сёлам и фамилиям, памятники, «Живые» и «Покинутые».
// node e2e/glavnaya.mjs http://localhost:ПОРТ [папка-для-скриншотов]
import { chromium } from "playwright";
const [base = "https://www.ossetia.live", shots] = process.argv.slice(2);
const VILLAGES = ["Тли", "Дагом", "Цмити"];
const FAMILIES = ["Суановы", "Абаевы", "Кадзаевы"];
const b = await chromium.launch();
const fails = [];
const ok = (cond, text) => { console.log(`${cond ? "✓" : "✗"} ${text}`); if (!cond) fails.push(text); };
for (const width of [1440, 390]) {
  // Первый визит (как инкогнито): интро с глобусом.
  let ctx = await b.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } });
  let p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  await p.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(800);
  if (shots) await p.screenshot({ path: `${shots}/glavnaya-srazu-${width}.png` });
  const bg = await p.locator(".map-app > .world-map").evaluate((el) => getComputedStyle(el).backgroundImage);
  ok(/radial-gradient|none/.test(bg), `${width}: заглушка карты (${bg.slice(0, 30)})`);
  await p.waitForSelector(".map-app > .world-map[data-projection]", { timeout: 20000 }).catch(() => {});
  ok((await p.locator(".map-app > .world-map").getAttribute("data-projection")) === "globe", `${width}: первый визит, глобус`);
  await p.waitForTimeout(2200);
  if (shots) await p.screenshot({ path: `${shots}/glavnaya-3s-${width}.png` });
  await ctx.close();
  // Повторный визит (интро уже было): тоже глобус.
  ctx = await b.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } });
  await ctx.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
  p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  await p.goto(`${base}/`, { waitUntil: "networkidle" });
  await p.waitForSelector(".map-app > .world-map[data-projection]", { timeout: 20000 }).catch(() => {});
  ok((await p.locator(".map-app > .world-map").getAttribute("data-projection")) === "globe", `${width}: повторный визит, глобус`);
  ok((await p.locator(".maplibregl-marker").count()) > 0, `${width}: точки фамилий на карте`);
  const input = p.locator(".map-search-panel input[role=combobox]");
  const sheet = () => p.locator(".map-bottom-sheet").innerText();
  // Сёла: подсказка «селение» и на вкладке «Селения» хотя бы одно село с фамилиями.
  for (const name of VILLAGES) {
    await input.fill(""); await input.click(); await input.fill(name.toLowerCase()); await p.waitForTimeout(400);
    const option = p.locator(".surname-suggest-list [role=option]", { hasText: name }).filter({ hasText: "селение" }).first();
    ok(await option.isVisible().catch(() => false), `${width}: подсказка села «${name}»`);
    if (name === "Тли" && shots) await p.screenshot({ path: `${shots}/poisk-tli-podskazka-${width}.png` });
    await option.click().catch(() => {});
    await p.waitForTimeout(1500);
    const text = await sheet();
    ok(/селени/.test(p.url()) || /mode=settlements/.test(p.url()), `${width}: «${name}» открывает вкладку «Селения»`);
    ok(text.includes(name) && /Фамилии отсюда|По «Потерянной Осетии»/.test(text), `${width}: «${name}»: карточка села с фамилиями`);
    if (name === "Тли" && shots) await p.screenshot({ path: `${shots}/poisk-tli-${width}.png` });
  }
  // Набор без выбора подсказки: счётчик «N селений · M фамилий» на вкладке «Селения».
  await p.goto(`${base}/?mode=settlements`, { waitUntil: "networkidle" });
  await input.click(); await input.fill("тли"); await p.waitForTimeout(1200);
  { const text = await sheet(); ok(/[1-9]\d* селени/.test(text) && /[1-9]\d* фамили/.test(text), `${width}: набрано «тли»: ${text.split("\n").find((l) => /селени/.test(l)) ?? text.slice(0, 60)}`); }
  // Фамилии: подсказка из каталога.
  await p.goto(`${base}/?mode=families`, { waitUntil: "networkidle" });
  for (const name of FAMILIES) {
    await input.fill(""); await input.click(); await input.fill(name.slice(0, 5)); await p.waitForTimeout(400);
    ok(await p.locator(".surname-suggest-list [role=option]", { hasText: name }).first().isVisible().catch(() => false), `${width}: подсказка фамилии «${name}»`);
  }
  // Режимы «Живые», «Покинутые» и поиск памятников.
  for (const [q, label, re] of [["villages=alive", "Живые", /[1-9]\d* селени/], ["villages=abandoned", "Покинутые", /[1-9]\d* покинут/], ["mode=monuments&q=" + encodeURIComponent("башня"), "памятники «башня»", /[1-9]\d* памятник/]]) {
    await p.goto(`${base}/?${q.startsWith("mode") ? q : "mode=settlements&" + q}`, { waitUntil: "networkidle" }); await p.waitForTimeout(1500);
    const text = await sheet();
    ok(re.test(text), `${width}: ${label}: ${text.split("\n").filter(Boolean).slice(0, 2).join(" ").slice(0, 70)}`);
  }
  ok(!errs.length, `${width}: ошибок JavaScript нет ${errs.join("; ")}`);
  await ctx.close();
}
await b.close();
console.log(fails.length ? `Не прошло: ${fails.length}` : "Всё прошло");
process.exit(fails.length ? 1 : 0);
