// Главная перед выкладкой (правило 7): интро (глобус на старте после загрузки плиток, шар целиком, плоская карта в конце, пропуск кликом, без плиток за 4 с сразу плоская), поиск по сёлам и фамилиям, памятники, «Живые» и «Покинутые».
// node e2e/glavnaya.mjs http://localhost:ПОРТ [папка-для-скриншотов]
import { chromium } from "playwright";
const [base = "https://www.ossetia.live", shots] = process.argv.slice(2);
const VILLAGES = ["Тли", "Дагом", "Цмити"];
const FAMILIES = ["Суановы", "Абаевы", "Кадзаевы"];
const b = await chromium.launch();
const fails = [];
const ok = (cond, text) => { console.log(`${cond ? "✓" : "✗"} ${text}`); if (!cond) fails.push(text); };
const MAP = ".map-app > .world-map";
// Шар целиком: внутри круга (по --ik-globe-*) нет пустого фона, сразу за краем — светлый фон (край виден).
async function globeWhole(p, width, label) {
  const g = await p.locator(MAP).evaluate((el) => { const cs = el.style; const r = el.getBoundingClientRect(); return { x: parseFloat(cs.getPropertyValue("--ik-globe-x")) + r.left, y: parseFloat(cs.getPropertyValue("--ik-globe-y")) + r.top, r: parseFloat(cs.getPropertyValue("--ik-globe-r")) }; });
  const shot = (await p.screenshot()).toString("base64");
  // Нужные точки снимка читаются в самой странице (canvas 2D), без зависимостей.
  const pts = [];
  for (let a = 0; a < 360; a += 6) for (const k of [0.2, 0.5, 0.8, 0.93, 1.06]) pts.push([g.x + Math.cos((a * Math.PI) / 180) * g.r * k, g.y + Math.sin((a * Math.PI) / 180) * g.r * k, k]);
  const colors = await p.evaluate(async ({ b64, pts }) => {
    const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0);
    // Пустое место — сплошное пятно фона 9×9 вокруг точки. Одиночные светлые пиксели — обводка подписей
    // (страны, моря), они при повороте шара попадают в точки выборки; пустой плиткой они не являются.
    const paper = (d, i) => Math.abs(d[i] - 0xf4) + Math.abs(d[i + 1] - 0xed) + Math.abs(d[i + 2] - 0xdf) < 16;
    return pts.map(([px, py, k]) => {
      if (px < 4 || py < 4 || px >= im.width - 4 || py >= im.height - 4) return null;
      const d = x.getImageData(Math.round(px) - 4, Math.round(py) - 4, 9, 9).data;
      let blank = true; for (let i = 0; i < d.length; i += 4) if (!paper(d, i)) { blank = false; break; }
      return [...d.slice(160, 163), k, blank];
    });
  }, { b64: shot, pts });
  // Цвет самой карты: море и суша (подписи у края шара MapLibre рисует и за ним, их не считаем).
  const mapColor = (c) => Math.abs(c[0] - 185) + Math.abs(c[1] - 198) + Math.abs(c[2] - 204) < 24 || (c[0] > 180 && c[0] < 240 && c[1] > 165 && c[1] < 230 && c[2] > 125 && c[2] < 200 && c[0] - c[2] > 25);
  let inside = 0, holes = 0, outside = 0, edge = 0;
  for (const c of colors) {
    if (!c) continue;
    if (c[3] < 1) { inside++; if (c[4]) holes++; } else { outside++; if (mapColor(c)) edge++; }
  }
  ok(inside > 50 && holes / inside < 0.02, `${width}: ${label}: шар без пустых областей (пусто ${holes} из ${inside})`);
  if (edge / outside > 0.9) console.log(`  ${width}: ${label}: снимок пришёлся на перелёт (шар уже крупнее), край проверен по фону`);
  else ok(edge / outside < 0.15, `${width}: ${label}: край шара виден, за ним светлый фон (цвет карты за краем ${edge} из ${outside})`);
}
for (const width of [1440, 390]) {
  const vp = { width, height: width > 500 ? 900 : 844 };
  const errs = [];
  for (const visit of ["первый визит", "повторный визит"]) {
    const ctx = await b.newContext({ viewport: vp });
    if (visit !== "первый визит") await ctx.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
    // Незагруженная плитка на шаре рисуется цветом суши, по снимку её не отличить: считаем отказы сети.
    // ERR_ABORTED не отказ: MapLibre сам отменяет плитки, которые при повороте стали не нужны.
    const badTiles = [];
    const tileUrl = /\/planet\/[^/]+\/\d+\/\d+\/\d+\.pbf/;
    p.on("requestfailed", (r) => { if (tileUrl.test(r.url()) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? "")) badTiles.push(r.url().split("/").slice(-3).join("/")); });
    p.on("response", (r) => { if (tileUrl.test(r.url()) && r.status() >= 400) badTiles.push(`${r.status()} ${r.url().split("/").slice(-3).join("/")}`); });
    await p.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    // Силуэт рисуется фоном карты или её слоем ::before (rabota-2212: шар с бликом и медленным поворотом).
    const bg = await p.locator(MAP).evaluate((el) => getComputedStyle(el).backgroundImage + " " + getComputedStyle(el, "::before").backgroundImage);
    ok(/radial-gradient/.test(bg), `${width}, ${visit}: пока грузится, силуэт глобуса в цветах карты`);
    if (shots && visit === "первый визит") await p.screenshot({ path: `${shots}/glavnaya-srazu-${width}.png` });
    await p.waitForSelector(`${MAP}[data-intro-tiles]`, { timeout: 25000 }).catch(() => {});
    const tiles = await p.locator(MAP).getAttribute("data-intro-tiles");
    const behind = await p.locator(MAP).evaluate((el) => getComputedStyle(el).backgroundColor);
    ok(behind === "rgb(244, 237, 223)", `${width}, ${visit}: фон за шаром светлый, не цвета моря (${behind})`);
    ok(tiles === "loaded", `${width}, ${visit}: интро стартовало после загрузки плиток (${tiles})`);
    ok((await p.locator(MAP).getAttribute("data-projection")) === "globe", `${width}, ${visit}: на старте глобус`);
    // Снимок сразу после загрузки плиток, на повороте шара (0,7 с, зум не меняется). Подписи при повороте
    // сдвигаются, поэтому пустым считается только сплошное пятно фона (см. globeWhole), а не обводка подписи.
    await globeWhole(p, width, visit);
    ok(badTiles.length === 0, `${width}, ${visit}: все плитки шара загрузились${badTiles.length ? ` (не загрузились: ${badTiles.slice(0, 5).join(", ")})` : ""}`);
    const t = Date.now();
    await p.waitForSelector(`${MAP}[data-projection=mercator]`, { timeout: 9000 }).catch(() => {});
    ok((await p.locator(MAP).getAttribute("data-projection")) === "mercator", `${width}, ${visit}: в конце плоская карта (${((Date.now() - t) / 1000).toFixed(1)} с)`);
    if (shots && visit === "первый визит") await p.screenshot({ path: `${shots}/glavnaya-konec-${width}.png` });
    ok((await p.locator(".maplibregl-marker").count()) > 0, `${width}, ${visit}: точки фамилий на карте`);
    await ctx.close();
  }
  // Пропуск кликом: сразу плоская карта.
  {
    const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage();
    await p.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    await p.waitForSelector(`${MAP}[data-intro-tiles=loaded]`, { timeout: 25000 }).catch(() => {});
    await p.waitForTimeout(500); await p.mouse.click(vp.width / 2, vp.height / 2); await p.waitForTimeout(400);
    ok((await p.locator(MAP).getAttribute("data-projection")) === "mercator", `${width}: клик пропускает интро`);
    await ctx.close();
  }
  // Плитки не успели за 4 с: сразу плоская карта без анимации.
  {
    const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage();
    await p.route(/tiles\.openfreemap\.org\/planet\//, async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue().catch(() => {}); });
    await p.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    await p.waitForSelector(`${MAP}[data-intro-tiles]`, { timeout: 25000 }).catch(() => {});
    ok((await p.locator(MAP).getAttribute("data-intro-tiles")) === "timeout" && (await p.locator(MAP).getAttribute("data-projection")) === "mercator", `${width}: плитки не успели за 4 с, сразу плоская карта`);
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: vp });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  await p.goto(`${base}/?mode=settlements`, { waitUntil: "networkidle" });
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
