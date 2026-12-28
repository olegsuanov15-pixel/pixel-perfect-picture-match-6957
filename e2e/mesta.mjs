// Места в отметках (задание 26.12.2026, docs/pravila-ironkarta.md п. 7).
//
// Запуск (пароль из Связки ключей, никуда не пишется):
//   IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//     node e2e/mesta.mjs [http://localhost:5210]
//
// 1. Форма отметки (вход тестовым аккаунтом brutusag5545): подсказки страны (Южная Осетия и Абхазия отдельно,
//    «Росссия» → «Россия», страна не из списка не отправляется) и города (Квайса, Ахалгори → Ленингор,
//    «Воадикавказ» → «Владикавказ», подпись источников). Форма не отправляется: аккаунт не меняется.
// 2. Очередь модерации: у тестового аккаунта нет прав админа, поэтому ответ getModeration подставной
//    (он узнаётся по ответу, на проде имя функции заменено хэшем). Проверяется «было → предлагается»
//    и кнопка «Принять исправление» рядом с «Одобрить»; запрос acceptPlaceFix перехватывается и в базу не уходит.
// Скриншоты 1440 и 390: ~/Desktop/ironkarta-mesta/.

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "http://localhost:5210").replace(/\/$/, "");
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: запускайте с IRONKARTA_TEST_PASSWORD из Связки ключей (см. начало файла).");
  process.exit(2);
}
const SHOTS = `${homedir()}/Desktop/ironkarta-mesta`;
mkdirSync(SHOTS, { recursive: true });
const clean = (value) => String(value).split(PASSWORD).join("***");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(clean(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`));
};

function seroval(value, counter = { i: 0 }) {
  if (value === null) return { t: 2, s: 0 };
  if (value === true) return { t: 2, s: 2 };
  if (value === false) return { t: 2, s: 3 };
  if (typeof value === "number") return { t: 0, s: value };
  if (typeof value === "string") return { t: 1, s: value };
  const i = counter.i++;
  if (Array.isArray(value)) return { t: 9, i, a: value.map((item) => seroval(item, counter)), o: 0 };
  const keys = Object.keys(value);
  return { t: 10, i, p: { k: keys, v: keys.map((key) => seroval(value[key], counter)) }, o: 0 };
}
function fnResponse(result) {
  const counter = { i: 0 };
  const top = counter.i++;
  const body = seroval(result, counter);
  return JSON.stringify({ t: 10, i: top, p: { k: ["result", "error", "context"], v: [body, { t: 2, s: 1 }, { t: 11, i: counter.i++, p: { k: [], v: [] }, o: 0 }] }, o: 0 });
}
function isFn(route, name) {
  try {
    return Buffer.from(decodeURIComponent(new URL(route.request().url()).pathname.split("/")[2]), "base64").toString().includes(name);
  } catch {
    return false;
  }
}

const FIX_ID = "00000000-0000-4000-8000-0000000002e1";
const QUEUE = {
  allowed: true,
  total: 2,
  page: 0,
  marks: [
    {
      id: FIX_ID, country: "Россия", city: "Воадикавказ", country_original: "Россия", city_original: "Воадикавказ", latitude: null, longitude: null,
      status: "pending", created_at: "2026-12-20T10:00:00Z", moderation_note: null, user_id: null, families: { name: "Гобаевы" }, accountId: null,
      countryFix: null, countryCandidates: [], cityFix: { city: "Владикавказ", country: null, reason: "typo" }, ossetia: "found",
    },
    {
      id: "00000000-0000-4000-8000-0000000002e2", country: "Россия москва", city: null, country_original: "Россия москва", city_original: null, latitude: null, longitude: null,
      status: "pending", created_at: "2026-12-19T10:00:00Z", moderation_note: null, user_id: null, families: { name: "Парастаевы" }, accountId: null,
      countryFix: null, countryCandidates: ["Россия"], cityFix: { city: "Москва", country: "Россия", reason: "extra" }, ossetia: null,
    },
  ],
};

async function login(page) {
  await page.goto(`${BASE}/profile`);
  await page.waitForURL((url) => url.pathname === "/auth", { timeout: 30000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('form button[type="submit"]');
  await page.waitForURL((url) => url.pathname !== "/auth", { timeout: 30000 });
}

const suggestions = (page, name) => page.locator(`input[name="${name}"]`).locator("xpath=ancestor::div[contains(@class,'place-field')]").locator(".place-suggest li").allInnerTexts();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await login(page);
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${BASE}/`);
    const open = page.locator(".sheet-add").first();
    await open.waitFor({ timeout: 40000 });
    const form = page.locator("#add-point form");
    // Кнопка видна ещё до оживления страницы: нажимаем, пока не откроется окно.
    for (let attempt = 0; attempt < 15 && !(await form.isVisible()); attempt++) {
      await open.click().catch(() => {});
      await page.waitForTimeout(2000);
    }
    await form.waitFor({ timeout: 40000 });
    await form.scrollIntoViewIfNeeded();
    const country = form.locator('input[name="country"]');
    const city = form.locator('input[name="city"]');

    await country.fill("Южн");
    await page.waitForTimeout(300);
    check(`${width}: в подсказках страны Южная Осетия`, (await suggestions(page, "country")).includes("Южная Осетия"));
    await country.fill("Абх");
    await page.waitForTimeout(200);
    check(`${width}: Абхазия отдельным пунктом`, (await suggestions(page, "country")).includes("Абхазия"));
    await country.fill("Росссия");
    await page.waitForTimeout(200);
    const fuzzy = await suggestions(page, "country");
    check(`${width}: «Росссия» → подсказка «Россия»`, fuzzy.includes("Россия") && fuzzy.some((line) => line.includes("Возможно")), fuzzy.join(" | "));
    await country.press("Tab");
    await page.waitForTimeout(300);
    check(`${width}: при уходе из поля «Росссия» исправилась на «Россия»`, (await country.inputValue()) === "Россия");
    check(`${width}: исходный текст страны сохранён отдельно`, (await form.locator('input[name="country_typed"]').inputValue()) === "Росссия");
    await city.fill("Воадикавказ");
    await page.waitForTimeout(200);
    check(`${width}: «Воадикавказ» → подсказка «Владикавказ»`, (await suggestions(page, "city")).includes("Владикавказ"));
    check(`${width}: под городом подпись источников`, (await form.locator(".place-credit").innerText()).includes("GeoNames"));

    await country.fill("Южная Осетия");
    await country.press("Tab");
    await page.waitForTimeout(300);
    await city.fill("Квай");
    await page.waitForTimeout(200);
    check(`${width}: Южная Осетия, «Квай» → Квайса`, (await suggestions(page, "city")).includes("Квайса"));
    await city.fill("Ахалг");
    await page.waitForTimeout(200);
    check(`${width}: «Ахалг» → Ленингор (Ахалгори)`, (await suggestions(page, "city")).includes("Ленингор"));
    await page.screenshot({ path: `${SHOTS}/forma-${width}.png` });

    await country.fill("Неведомия");
    await country.press("Tab");
    await page.waitForTimeout(300);
    const message = await country.evaluate((input) => input.validationMessage);
    check(`${width}: страна не из списка не отправляется`, message === "Выберите страну из списка", message);
    await country.fill("");
    await city.fill("");
    await page.keyboard.press("Escape");
  }

  // ---------- очередь модерации (подставной ответ) ----------
  const accepted = [];
  await page.route("**/_serverFn/**", async (route) => {
    const body = route.request().postData() ?? "";
    // Подставной ответ берёт заголовки настоящего (по ним клиент узнаёт формат), статус 200.
    if (isFn(route, "acceptPlaceFix") || body.includes(FIX_ID)) {
      accepted.push(body);
      const response = await route.fetch();
      return route.fulfill({ response, status: 200, body: fnResponse({ country: "Россия", city: "Владикавказ" }) });
    }
    const response = await route.fetch();
    if (isFn(route, "getModeration")) return route.fulfill({ response, status: 200, body: fnResponse(QUEUE) });
    const text = await response.text();
    if (text.includes('"allowed"') && text.includes('"marks"')) return route.fulfill({ response, body: fnResponse(QUEUE) });
    return route.fulfill({ response, body: text });
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${BASE}/admin`);
    const fix = page.locator('[data-testid="place-fix"]').first();
    await fix.waitFor({ timeout: 40000 });
    const text = await fix.innerText();
    check(`${width}: «было → предлагается»`, text.includes("Россия, Воадикавказ") && text.includes("Россия, Владикавказ"), text.replace(/\s+/g, " "));
    check(`${width}: причина «похоже на опечатку»`, text.includes("похоже на опечатку"));
    const article = page.locator("article").filter({ hasText: "Гобаевы" });
    check(`${width}: точка найдена в справочнике мест Осетии`, (await article.innerText()).includes("справочнике мест Осетии"));
    const row = article.locator("div.flex").filter({ has: page.getByRole("button", { name: "Одобрить" }) });
    check(`${width}: «Принять исправление» рядом с «Одобрить»`, (await row.getByRole("button", { name: "Принять исправление" }).count()) === 1);
    const second = await page.locator("article").filter({ hasText: "Парастаевы" }).innerText();
    check(`${width}: «Россия москва» → «Россия, Москва»`, second.includes("Россия, Москва"));
    check(`${width}: в тексте очереди нет длинного тире`, !(await page.locator("main").innerText()).includes("—"));
    await fix.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/moderaciya-${width}.png` });
    if (width === 1440) {
      await row.getByRole("button", { name: "Принять исправление" }).click();
      await page.getByText("Исправление принято").waitFor({ timeout: 10000 });
      check("кнопка отправляет acceptPlaceFix с номером отметки", accepted.some((body) => body.includes(FIX_ID)));
    }
  }
  // Запросы, начатые до снятия подмены, не должны падать после закрытия браузера.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  check("ошибок JavaScript нет", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (error) {
  await page.screenshot({ path: `${SHOTS}/oshibka.png` }).catch(() => {});
  check("сценарий дошёл до конца", false, error instanceof Error ? error.message.split("\n").slice(0, 3).join(" ") : String(error));
} finally {
  await page.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
  await browser.close();
}
const failed = results.filter((row) => !row.ok).length;
console.log(`\nПроверок: ${results.length}, не прошло: ${failed}. Скриншоты: ${SHOTS}`);
process.exit(failed ? 1 : 0);
