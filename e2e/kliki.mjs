// Проверка кликов после выкладки (правила, п. 7): гостем и со входом, 1440 и 390.
// IRONKARTA_TEST_PASSWORD=… node e2e/kliki.mjs [сайт] [папка снимков]
// Карта с точками → «Каталог» → фамилия → точка на карте → «Мой род» → «Сообщения»; гость: форма точки (без отправки), вход, регистрация,
// уход с карты в конце интро (4, 5 и 6 с).
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.argv[2] ?? "https://www.ossetia.live";
const OUT = process.argv[3] ?? "/tmp/kliki";
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let fails = 0;
const ok = (cond, text) => { console.log(`${cond ? "✓" : "✗"} ${text}`); if (!cond) fails += 1; };
for (const signed of [false, true]) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const tag = `${signed ? "вход" : "гость"} ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    ctx.setDefaultTimeout(20000);
    await ctx.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
    if (signed) {
      await p.goto(`${BASE}/auth`);
      await p.fill('input[name="email"]', EMAIL);
      await p.fill('input[name="password"]', PASSWORD);
      await p.click('form button[type="submit"]');
      await p.waitForURL((u) => u.pathname !== "/auth", { timeout: 20000 });
    }
    await p.goto(`${BASE}/`, { waitUntil: "networkidle" });
    // Интро главной идёт при каждом открытии (~5 с): точки ставятся в его конце.
    await p.waitForSelector(".ik-pin, .ik-cluster, .maplibregl-marker", { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1000);
    const pins = await p.locator(".ik-pin, .ik-cluster, .maplibregl-marker").count();
    ok(pins > 0, `${tag}: карта с точками (${pins})`);
    await p.screenshot({ path: `${OUT}/${signed ? "in" : "guest"}-map-${w}.png` });
    // точка: кластер или пин открывает карточку
    // Пин внутри экрана (не под панелями и не за краем): иначе клик уходит мимо.
    const idx = await p.locator(".ik-pin").evaluateAll((els) => els.findIndex((el) => { const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const top = document.elementFromPoint(x, y); return r.width > 0 && x > 0 && y > 0 && x < innerWidth && y < innerHeight && (top === el || el.contains(top)); }));
    const pin = p.locator(".ik-pin").nth(Math.max(idx, 0));
    if (idx >= 0) {
      await pin.click().catch(() => {});
      await p.waitForTimeout(1200);
      const card = await p.locator(".selected-point-row").first().isVisible().catch(() => false);
      ok(card, `${tag}: точка открывается`);
      await p.screenshot({ path: `${OUT}/${signed ? "in" : "guest"}-point-${w}.png` });
      await p.keyboard.press("Escape").catch(() => {});
    }
    // Каталог
    await p.locator('a[href="/catalog"]:visible').first().click();
    await p.waitForURL((u) => u.pathname === "/catalog");
    // Каталог дорисовывается после перехода: ждём строки, а не фиксированную паузу.
    await p.waitForFunction(() => document.querySelectorAll(".app-list-row").length > 50, null, { timeout: 15000 }).catch(() => {});
    ok((await p.locator(".app-list-row").count()) > 50, `${tag}: каталог`);
    await p.locator(".app-list-row").nth(3).click();
    await p.waitForURL((u) => u.pathname.startsWith("/surname/"));
    ok(true, `${tag}: фамилия из каталога · ${decodeURIComponent(new URL(p.url()).pathname)}`);
    // Мой род
    await p.goto(`${BASE}/profile`, { waitUntil: "networkidle" }).catch(() => {});
    await p.waitForTimeout(1200);
    const path = new URL(p.url()).pathname;
    ok(signed ? path === "/profile" : path === "/auth" || path === "/profile", `${tag}: «Мой род» · ${path}`);
    await p.screenshot({ path: `${OUT}/${signed ? "in" : "guest"}-moy-rod-${w}.png` });
    if (signed) {
      await p.goto(`${BASE}/messages`, { waitUntil: "networkidle" });
      await p.waitForTimeout(1200);
      const text = await p.locator("main").innerText().catch(() => "");
      ok(new URL(p.url()).pathname === "/messages" && text.length > 20, `${tag}: «Сообщения» открылись`);
      await p.screenshot({ path: `${OUT}/in-messages-${w}.png` });
    } else {
      for (const route of ["/auth", "/register"]) {
        await p.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
        ok((await p.locator('input[name="email"]').count()) > 0, `${tag}: ${route} с полем почты`);
      }
      // гость: форма своей точки открывается и заполняется, не отправляется (иначе ляжет в модерацию)
      await p.goto(`${BASE}/surname/${encodeURIComponent("Суановы")}`, { waitUntil: "networkidle" });
      await p.waitForTimeout(800);
      const add = p.getByRole("button", { name: /Добавить свою точку/ }).first();
      if (await add.count()) {
        await add.click();
        await p.waitForTimeout(800);
        // С 22.12 гость точку не ставит: в окне «зарегистрируйтесь» и кнопки «Зарегистрироваться» и «Войти».
        const reg = await p.locator('.point-dialog a[href^="/register"]').count();
        const login = await p.locator('.point-dialog a[href^="/auth"]').count();
        ok(reg > 0 && login > 0, `${tag}: окно точки гостя: «Зарегистрироваться» и «Войти» (не отправлялось)`);
        await p.screenshot({ path: `${OUT}/guest-point-form-${w}.png` });
      } else ok(false, `${tag}: нет кнопки «Добавить свою точку»`);
      // Уход с карты в конце интро (4–6 с): отложенные шаги интро не должны трогать убранную карту.
      for (const wait of [4000, 5000, 6000]) {
        await p.goto(`${BASE}/`, { waitUntil: "load" });
        await p.waitForTimeout(wait);
        await p.locator('a[href="/catalog"]:visible').first().click();
        await p.waitForURL((u) => u.pathname === "/catalog");
        await p.waitForTimeout(2000);
      }
      ok(errs.length === 0, `${tag}: уход с карты в конце интро без ошибок`);
    }
    ok(errs.length === 0, `${tag}: ошибок JavaScript нет${errs.length ? " · " + errs.join(" | ") : ""}`);
    await ctx.close();
  }
}
await b.close();
console.log(fails ? `Не прошло: ${fails}` : "Всё прошло");
process.exit(fails ? 1 : 0);
