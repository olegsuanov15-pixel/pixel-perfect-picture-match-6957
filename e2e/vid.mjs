// Общая панорама и вкладки рода (задание 28.12.2026, docs/pravila-ironkarta.md, п. 7).
//
//   IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//     node e2e/vid.mjs http://localhost:ПОРТ [метка-снимков]
//
// 1. Панорама: на главной, в каталоге, на странице фамилии и села без своей заставки (Ксурт) стоит новая общая
//    панорама (obshchaya-panorama-1920 на 1440, -780 на 390), старой caucasus-panorama нет нигде (на главной шапка
//    над картой без панорамы); надписи («Каталог фамилий», название фамилии и села, «Иронкарта» в шапке) читаются:
//    контраст цвета текста с фоном под ним (текст прозрачный, подложка остаётся, худшие 10% точек фона) не ниже 4,5:1.
// 2. Вкладки «Обзор / Родословная / Селения / Источники» видны сразу, без прокрутки и кликов, на странице фамилии
//    (гостем и со входом) и в «Мой род» (по ссылке в шапке или в нижнем меню); без ?tab= активна «Обзор»;
//    переключение на «Родословную», «Селения», «Источники» и обратно работает внутри «Мой род».
// На время проверки тестовому аккаунту ставится фамилия Суановы (только профиль), в конце профиль возвращается.
// Снимки: ~/Desktop/ironkarta-vid/posle-*.png (или с меткой из второго аргумента).

import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "http://localhost:5200").replace(/\/$/, "");
const TAG = process.argv[3] ?? "posle";
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: запускайте с IRONKARTA_TEST_PASSWORD из Связки ключей.");
  process.exit(2);
}
const SHOTS = `${homedir()}/Desktop/ironkarta-vid`;
mkdirSync(SHOTS, { recursive: true });
const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^"|"$/g, "")];
    }),
);
const SUPABASE = env.VITE_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const STORAGE_KEY = `sb-${env.VITE_SUPABASE_PROJECT_ID}-auth-token`;
const clean = (value) => String(value).split(PASSWORD).join("***");
const log = (...parts) => console.log(clean(parts.join(" ")));
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  log(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`);
};
async function rest(token, path, init = {}) {
  const r = await fetch(`${SUPABASE}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation", ...init.headers },
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

const SIZES = [
  [1440, 900],
  [390, 844],
];
const settle = (page) => page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});

/** Новая панорама на месте, старой нет; у видимой картинки файл под ширину экрана. */
async function panorama(page, where, w) {
  const info = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll("img")];
    const old = imgs.filter((i) => /caucasus-panorama/.test(i.currentSrc || i.src)).length;
    const shown = imgs
      .filter((i) => i.dataset.panorama === "obshchaya")
      .filter((i) => {
        const r = i.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(i).visibility !== "hidden" && getComputedStyle(i).display !== "none";
      })
      .map((i) => ({ src: i.currentSrc, done: i.complete && i.naturalWidth > 0 }));
    return { old, shown };
  });
  const want = w > 600 ? "obshchaya-panorama-1920" : "obshchaya-panorama-780";
  check(`${where} ${w}: старой caucasus-panorama нет`, info.old === 0, `${info.old}`);
  check(
    `${where} ${w}: видна новая панорама ${want}`,
    info.shown.length > 0 && info.shown.every((s) => s.src.includes(want) && s.done),
    info.shown.map((s) => s.src.split("/").pop()).join(", ") || "нет",
  );
}

/**
 * Контраст надписи с фоном под ней: цвет текста из стилей, текст скрывается, фон снимается;
 * берётся худшие 10% точек фона (для белого текста самые светлые, для тёмного самые тёмные).
 */
async function readable(page, selector, where) {
  const el = page.locator(selector).first();
  if (!(await el.count())) return check(`${where}: надпись ${selector} есть`, false);
  await el.scrollIntoViewIfNeeded().catch(() => {});
  const box = await el.boundingBox();
  const color = await el.evaluate((n) => getComputedStyle(n).color);
  // Прячется только текст (прозрачный цвет), подложка кнопки и тени остаются.
  await page.addStyleTag({ content: "[data-vid-hide], [data-vid-hide] * { color: transparent !important; text-shadow: none !important; transition: none !important; }" });
  await el.evaluate((n) => n.setAttribute("data-vid-hide", ""));
  // Внутрь на 6 px: белая рамка кнопки и скруглённые углы не фон под текстом.
  const inset = Math.min(6, box.height / 4);
  const shot = await page.screenshot({ clip: { x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset } });
  await el.evaluate((n) => n.removeAttribute("data-vid-hide"));
  if (process.env.VID_DEBUG) (await import("node:fs")).writeFileSync(`${process.env.VID_DEBUG}/${where.replace(/[^\wа-яё]+/gi, "_")}.png`, shot);
  const ratio = await page.evaluate(
    async ([b64, color]) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, img.width, img.height).data;
      const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const lum = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
      // Цвет текста: rgb(...) или oklch(...) — через canvas приводим к sRGB.
      const t = new OffscreenCanvas(1, 1).getContext("2d");
      t.fillStyle = color;
      t.fillRect(0, 0, 1, 1);
      const [tr, tg, tb] = t.getImageData(0, 0, 1, 1).data;
      const Lt = lum(tr, tg, tb);
      const ratios = [];
      for (let i = 0; i < d.length; i += 4) {
        const Lb = lum(d[i], d[i + 1], d[i + 2]);
        ratios.push((Math.max(Lt, Lb) + 0.05) / (Math.min(Lt, Lb) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      return ratios[Math.floor(ratios.length * 0.1)];
    },
    [shot.toString("base64"), color],
  );
  check(`${where}: надпись читается`, ratio >= 4.5, `контраст ${ratio.toFixed(1)}:1`);
}

/** Четыре вкладки видны в первом экране, без прокрутки; активна ожидаемая. */
async function tabsVisible(page, where, active = "Обзор") {
  await page
    .locator('[role="tablist"][aria-label="Разделы фамилии"] [role="tab"][aria-selected="true"]', { hasText: active })
    .waitFor({ timeout: 20000 })
    .catch(() => {});
  const tabs = await page.evaluate(() =>
    [...document.querySelectorAll('[role="tablist"][aria-label="Разделы фамилии"] [role="tab"]')].map((t) => {
      const r = t.getBoundingClientRect();
      return { text: t.textContent.trim(), selected: t.getAttribute("aria-selected") === "true", top: r.top, bottom: r.bottom, h: innerHeight };
    }),
  );
  const names = tabs.map((t) => t.text).join(" / ");
  check(`${where}: вкладки Обзор / Родословная / Селения / Источники`, names === "Обзор / Родословная / Селения / Источники", names);
  check(`${where}: вкладки в первом экране без прокрутки`, tabs.length === 4 && tabs.every((t) => t.top >= 0 && t.bottom <= t.h), tabs.map((t) => Math.round(t.bottom)).join(","));
  check(`${where}: активна «${active}»`, tabs.find((t) => t.selected)?.text === active);
}

const browser = await chromium.launch();
let token = null;
let userId = null;
let snapshot = null;
try {
  // ---------- 1. Панорама и вкладки гостем ----------
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${BASE}/`);
    await page.locator(".site-header .brand-copy").first().waitFor({ timeout: 20000 });
    await page.mouse.click(5, h - 5).catch(() => {}); // пропустить интро
    await page.waitForTimeout(2500);
    await settle(page);
    // На главной шапка над картой без панорамы (так задумано), проверяем только, что старой нет.
    const oldHome = await page.evaluate(() => [...document.querySelectorAll("img")].filter((i) => /caucasus-panorama/.test(i.currentSrc || i.src)).length);
    check(`главная ${w}: старой caucasus-panorama нет`, oldHome === 0, `${oldHome}`);
    await readable(page, ".site-header .brand-copy", `главная ${w}, «Иронкарта» в шапке`);
    await page.screenshot({ path: `${SHOTS}/${TAG}-glavnaya-${w}.png` });

    await page.goto(`${BASE}/catalog`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    await settle(page);
    await panorama(page, "каталог", w);
    await readable(page, ".landscape-hero h1", `каталог ${w}, «Каталог фамилий»`);
    await readable(page, ".site-header .brand-copy", `каталог ${w}, «Иронкарта» в шапке`);
    // Картинка шапки не занимает ячейку сетки: логотип у левого края, меню справа от него.
    const brandX = (await page.locator(".site-header .brand").boundingBox())?.x ?? 9999;
    check(`каталог ${w}: логотип в шапке у левого края`, brandX < (w > 700 ? 200 : 40), `x=${Math.round(brandX)}`);
    await page.screenshot({ path: `${SHOTS}/${TAG}-katalog-${w}.png` });

    await page.goto(`${BASE}/surname/suanovy`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    await settle(page);
    await panorama(page, "фамилия", w);
    await readable(page, ".landscape-hero h1", `фамилия ${w}, «Суановы»`);
    await tabsVisible(page, `фамилия гостем ${w}`);
    await page.screenshot({ path: `${SHOTS}/${TAG}-familiya-${w}.png` });

    await page.goto(`${BASE}/village/${encodeURIComponent("ксурт")}`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    await settle(page);
    await panorama(page, "село без заставки (Ксурт)", w);
    await readable(page, ".landscape-hero h1", `село ${w}, «Ксурт»`);
    await page.screenshot({ path: `${SHOTS}/${TAG}-selo-${w}.png` });

    // Своя заставка села не заменена общей.
    await page.goto(`${BASE}/village/${encodeURIComponent("тли")}`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    const own = await page.locator('.landscape-hero img[data-panorama="selo"]').count();
    check(`село со своей заставкой (Тли) ${w}: заставка своя`, own === 1);

    check(`гость ${w}: нет ошибок JavaScript`, errors.length === 0, errors.slice(0, 2).join(" | "));
    await page.close();
  }

  // ---------- 2. «Мой род» со входом ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(clean(e.message)));
  await page.goto(`${BASE}/auth?returnTo=%2Fcatalog`);
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('form button[type="submit"]');
  await page.waitForURL((u) => u.pathname !== "/auth", { timeout: 20000 });
  token = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null")?.access_token ?? null, STORAGE_KEY);
  userId = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
  check("вход по почте", Boolean(token));
  snapshot = (await rest(token, `profiles?id=eq.${userId}&select=display_name,family_name,country,city`)).body?.[0] ?? null;
  const patch = await rest(token, `profiles?id=eq.${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ display_name: "Тест", family_name: "Суановы", country: snapshot?.country || "Испания", city: snapshot?.city || "Барселона" }),
  });
  check("фамилия Суановы на время проверки", patch.status === 200, `HTTP ${patch.status}`);

  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${BASE}/catalog`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    await settle(page);
    const link = w > 700 ? page.locator(".header-nav a[href='/profile']") : page.locator(".bottom-navigation a[href='/profile']");
    await link.first().click();
    await page.waitForURL((u) => u.pathname === "/profile", { timeout: 15000 });
    await page.locator(".kab-hero").waitFor({ timeout: 20000 });
    check(`«Мой род» ${w}: адрес без ?tab=`, !new URL(page.url()).searchParams.has("tab"), page.url());
    await tabsVisible(page, `«Мой род» ${w}`);
    check(`«Мой род» ${w}: «Обзор» это кабинет`, (await page.locator(".kab-grid").count()) === 1);
    await panorama(page, "«Мой род»", w);
    await readable(page, ".kab-hero h1", `«Мой род» ${w}, имя в шапке`);
    await readable(page, ".kab-hero .kab-hero-edit", `«Мой род» ${w}, «Редактировать профиль»`);
    await page.locator(".kab-rod .kab-circle-wrap, .kab-rod p").first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/${TAG}-moy-rod-${w}.png` });

    for (const [label, tab, marker] of [
      ["Родословная", "tree", ".surname-embedded"],
      ["Селения", "villages", ".surname-embedded"],
      ["Источники", "sources", ".surname-embedded #surname-sources"],
    ]) {
      const tabButton = page.locator('[aria-label="Разделы фамилии"] [role="tab"]', { hasText: label });
      if (!(await tabButton.count())) {
        check(`«Мой род» ${w}: вкладка «${label}» есть`, false);
        continue;
      }
      await tabButton.click();
      await page.waitForURL((u) => u.searchParams.get("tab") === tab, { timeout: 10000 });
      await page.locator(marker).first().waitFor({ timeout: 20000 }).catch(() => {});
      const shown = await page.locator(marker).count();
      check(`«Мой род» ${w}: «${label}» открывается внутри кабинета`, shown > 0 && new URL(page.url()).pathname === "/profile");
      await tabsVisible(page, `«Мой род» ${w}, «${label}»`, label);
      if (tab === "tree") await page.screenshot({ path: `${SHOTS}/${TAG}-moy-rod-rodoslovnaya-${w}.png` });
    }
    const overview = page.locator('[aria-label="Разделы фамилии"] [role="tab"]', { hasText: "Обзор" });
    if (await overview.count()) {
      await overview.click();
      await page.waitForURL((u) => !u.searchParams.has("tab"), { timeout: 10000 });
    }
    const back = await page.locator(".kab-grid").waitFor({ timeout: 10000 }).then(() => true, () => false);
    check(`«Мой род» ${w}: обратно на «Обзор»`, back);

    await page.goto(`${BASE}/surname/suanovy`);
    await page.locator(".landscape-hero h1").waitFor({ timeout: 20000 });
    await tabsVisible(page, `фамилия со входом ${w}`);
  }
  check("со входом: нет ошибок JavaScript", errors.length === 0, errors.slice(0, 2).join(" | "));
} finally {
  if (token && userId && snapshot) {
    const back = await rest(token, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify(snapshot) });
    check("профиль возвращён как был", back.status === 200, `HTTP ${back.status}`);
  }
  await browser.close();
}
log(failed ? `\nНе прошло: ${failed}` : "\nВсё прошло");
process.exit(failed ? 1 : 0);
