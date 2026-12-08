// Кабинет «Мой род» (/profile) с настоящим входом тестового аккаунта (docs/pravila-ironkarta.md, п. 7).
//
//   IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//     node e2e/kabinet.mjs [http://localhost:5200]
//
// На время проверки в профиль пишутся тестовые имя, фамилия Суановы и город, в линию три поколения;
// в конце профиль и линия возвращаются как были, даже если проверка упала. Отметок на карте не создаём
// (они ушли бы в очередь модерации).
// Тест работает и на прод-сборке (там имена серверных функций в адресе заменены хэшем): подставляемые ответы
// узнаются по содержимому. Для этого у тестового аккаунта есть постоянный принятый и прочитанный диалог со вторым
// тестовым аккаунтом (brutusag5545+2, создан 8.12.2026); его не удаляем. Второго аккаунта для настоящего запроса нет, поэтому состояние
// «с новыми входящими» снимается с подставленным ответом getInbox (только в этом браузере, в базу ничего
// не пишется); в отчёте это сказано. Скриншоты: ~/Desktop/ironkarta-intro/kabinet-*.png.

import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "http://localhost:5200").replace(/\/$/, "");
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: запускайте с IRONKARTA_TEST_PASSWORD из Связки ключей.");
  process.exit(2);
}
const SHOTS = `${homedir()}/Desktop/ironkarta-intro`;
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
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  log(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`);
};

async function rest(token, path, init = {}) {
  const response = await fetch(`${SUPABASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers,
    },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const PROFILE_FIELDS = "display_name,family_name,surname_form,country,city,show_on_map,allow_messages,email_notifications";
const LINE_FIELDS = "generation,given_name,patronymic,birth_year,death_year,is_living,place,note,evidence_kind,evidence_url";

/** Ответ serverFn в формате seroval: только то, что нужно для подставных входящих. */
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
/** На dev-сервере имя функции видно в адресе (base64); на прод-сборке там хэш. */
function isFn(route, name) {
  try {
    return Buffer.from(decodeURIComponent(new URL(route.request().url()).pathname.split("/")[2]), "base64").toString().includes(name);
  } catch {
    return false;
  }
}

function inboxResponse(rows) {
  const counter = { i: 0 };
  const top = counter.i++;
  const result = seroval(rows, counter);
  return JSON.stringify({ t: 10, i: top, p: { k: ["result", "error", "context"], v: [result, { t: 2, s: 1 }, { t: 11, i: counter.i++, p: { k: [], v: [] }, o: 0 }] }, o: 0 });
}

async function login(page) {
  await page.goto(`${BASE}/profile`);
  await page.waitForURL((url) => url.pathname === "/auth", { timeout: 20000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('form button[type="submit"]');
  await page.waitForURL((url) => url.pathname !== "/auth", { timeout: 20000 });
}
const tokenOf = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.access_token ?? null, STORAGE_KEY);

const browser = await chromium.launch();
let token = null;
let userId = null;
let snapshot = null;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(clean(error.message)));
  await login(page);
  token = await tokenOf(page);
  userId = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub;
  check("вход по почте", Boolean(token));

  const profile = await rest(token, `profiles?id=eq.${userId}&select=${PROFILE_FIELDS}`);
  const lines = await rest(token, `user_lineage_people?select=${LINE_FIELDS}&order=generation`);
  snapshot = { profile: profile.body?.[0], lines: lines.body ?? [] };
  log(`исходно: фамилия «${snapshot.profile?.family_name ?? ""}», поколений ${snapshot.lines.length}`);

  // ---------- Пустой профиль: кабинета нет, сразу редактирование ----------
  if (!snapshot.profile?.family_name && !snapshot.profile?.display_name) {
    await page.goto(`${BASE}/profile`);
    await page.waitForSelector('input[name="name"]', { timeout: 20000 });
    check("пустой профиль открывается в редактировании", true);
  }

  // ---------- Тестовые данные ----------
  const patch = await rest(token, `profiles?id=eq.${userId}`, {
    method: "PATCH",
    body: JSON.stringify({ display_name: "Тест", family_name: "Суановы", country: "Испания", city: "Барселона", show_on_map: true }),
  });
  check("профиль на время проверки", patch.status === 200, `HTTP ${patch.status}`);
  await rest(token, `user_lineage_people?owner_id=eq.${userId}`, { method: "DELETE" });
  const people = [
    { generation: 0, given_name: "Тест", patronymic: "Тестович", is_living: true },
    { generation: 1, given_name: "Тестовый отец", patronymic: null, is_living: true },
    { generation: 2, given_name: "Тестовый дед", patronymic: "Давидович", is_living: true },
  ].map((row) => ({ ...row, owner_id: userId }));
  const insert = await rest(token, "user_lineage_people", { method: "POST", body: JSON.stringify(people) });
  check("линия на время проверки", insert.status === 201, `HTTP ${insert.status}`);

  // ---------- Кабинет без входящих ----------
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${BASE}/profile`);
    await page.waitForSelector(".kab-line .kabinet-line", { timeout: 30000 });
    await page.waitForSelector(".kab-world", { timeout: 20000 });
    await page.waitForTimeout(3500);
    const text = await page.locator("main").innerText();
    check(`${width}: имя в единственном числе`, (await page.locator(".kab-hero h1").innerText()) === "Тест Суанов");
    check(`${width}: род ссылкой и город`, /Род Суановых/.test(text) && /сейчас Барселона/i.test(text));
    check(`${width}: без нового блока «Входящие» нет`, (await page.locator(".kab-inbox").count()) === 0);
    check(`${width}: колокольчик без цифры`, (await page.locator(".notification-bell .unread-dot").count()) === 0);
    check(`${width}: «Моя линия» с «не записан» и подсказкой`, /Давид/.test(text) && /прадед · не записан/.test(text) && /Записано три поколения: вы, отец и дед\. Следующий шаг: прадед\./.test(text));
    check(`${width}: кнопка «Добавить прадеда»`, (await page.getByRole("link", { name: "Добавить прадеда" }).count()) === 1);
    const circle = await page.locator(".kabinet-circle").innerText().catch(() => "");
    check(`${width}: «это вы» в круге рода`, circle.includes("это вы"));
    check(`${width}: подписи на круге (Ксурт, Суан, братья, Дзагоевы, Парастаевы)`, ["Ксурт", "Суан", "Даур", "Мисик", "Цаллаг", "Дауровы", "Мисиковы", "Цаллаговы", "Дзагоевы", "Парастаевы"].every((name) => circle.includes(name)));
    const minFont = await page.evaluate(() => Math.min(...[...document.querySelectorAll(".kabinet-circle svg text")].filter((t) => t.textContent?.trim()).map((t) => t.getBoundingClientRect().height)));
    check(`${width}: подписи круга читаются`, minFont >= 9, `наименьшая высота подписи ${minFont.toFixed(1)} px`);
    check(`${width}: своя отметка без противоречия`, /Вашей отметки на карте пока нет/.test(text) && !/Показан на карте/.test(text));
    check(`${width}: нет заглушек в квадратных скобках`, !/\[[^\]]*\]/.test(text));
    check(`${width}: нет длинного тире`, !text.includes("—"));
    if (width === 390) check("390: нижнее меню «Мой род»", (await page.locator(".bottom-navigation").innerText()).includes("Мой род"));
    else check("1440: в шапке «Мой род»", (await page.locator("header").first().innerText()).includes("Мой род"));
    await page.screenshot({ path: `${SHOTS}/kabinet-bez-vhodyashchih-${width}.png`, fullPage: true });
  }

  // ---------- Женская форма фамилии ----------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/profile?edit=profile`);
  await page.waitForSelector(".surname-form", { timeout: 30000 });
  const formText = await page.locator(".surname-form").innerText();
  check("в профиле выбор «Суанов» / «Суанова»", formText.includes("Суанов") && formText.includes("Суанова"));
  check("по умолчанию мужская форма", await page.getByRole("radio", { name: "Суанов", exact: true }).isChecked());
  const familyField = page.locator('input[name="family"]');
  for (const invariant of ["Дзаттиаты", "Челехсаты", "Гецати"]) {
    await familyField.fill(invariant);
    await page.waitForTimeout(150);
    check(`«${invariant}»: выбора формы нет`, (await page.locator(".surname-form").count()) === 0);
  }
  await familyField.fill("Дзантиевы");
  await page.waitForSelector(".surname-form", { timeout: 5000 }).catch(() => {});
  const typed = await page.locator(".surname-form").innerText().catch(() => "");
  check("«Дзантиевы»: выбор «Дзантиев / Дзантиева» появляется при вводе", typed.includes("Дзантиев") && typed.includes("Дзантиева"));
  await familyField.fill("Суановы");
  const female = await rest(token, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify({ surname_form: "f" }) });
  check("женская форма сохраняется в профиле", female.status === 200 && female.body?.[0]?.surname_form === "f", `HTTP ${female.status}`);
  await page.goto(`${BASE}/profile`);
  await page.waitForSelector(".kab-hero h1", { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector(".kab-hero h1")?.textContent === "Тест Суанова", null, { timeout: 15000 }).catch(() => {});
  check("в кабинете «Тест Суанова»", (await page.locator(".kab-hero h1").innerText()) === "Тест Суанова");
  await page.screenshot({ path: `${SHOTS}/kabinet-zhenskaya-forma-1440.png` });
  const bad = await rest(token, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify({ surname_form: "x" }) });
  check("база не принимает другие значения формы", bad.status === 400, `HTTP ${bad.status}`);
  await rest(token, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify({ surname_form: "m" }) });

  // ---------- Колокольчик: модерация (подставленный ответ getNotifications) ----------
  const reviewed = new Date(Date.now() - 3600000).toISOString();
  const notes = {
    events: [
      { id: "mark:1:approved", kind: "mark", status: "approved", place: "Барселона", note: "", at: reviewed, family: null },
      { id: "mark:2:rejected", kind: "mark", status: "rejected", place: "Мадрид", note: "Город указан неточно", at: reviewed, family: null },
      { id: "story:3:accepted", kind: "story", status: "accepted", place: "", note: "", at: reviewed, family: { name: "Суановы", slug: "suanovy" } },
    ],
    pending: null,
  };
  await page.evaluate((key) => localStorage.removeItem(key), `ironkarta-bell-seen:${userId}`);
  await page.route("**/_serverFn/**", async (route) => {
    // На проде имя функции в адресе заменено хэшем: узнаём getNotifications по ответу (ключи events и pending).
    const response = await route.fetch();
    const text = await response.text();
    if (!(isFn(route, "getNotifications") || (text.includes('"events"') && text.includes('"pending"')))) return route.fulfill({ response, body: text });
    return route.fulfill({ response, body: inboxResponse(notes) });
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate((key) => localStorage.removeItem(key), `ironkarta-bell-seen:${userId}`);
    await page.goto(`${BASE}/profile`);
    await page.waitForSelector(".kab-line .kabinet-line", { timeout: 30000 });
    check(`${width}: в шапке нет ложного «Фамилия рода не указана»`, !(await page.locator(".kab-hero").innerText()).includes("не указана"));
    await page.waitForSelector(".notification-bell .unread-dot", { timeout: 20000 }).catch(() => {});
    const dot = await page.locator(".notification-bell .unread-dot").first().innerText().catch(() => "");
    check(`${width}: колокольчик считает решения модерации`, dot === "3", dot);
    check(`${width}: модерации нет во «Входящих»`, (await page.locator(".kab-inbox").count()) === 0);
    await page.locator(".notification-bell").first().click();
    await page.waitForSelector(".bell-menu", { timeout: 10000 });
    await page.waitForTimeout(400);
    const menu = await page.locator(".bell-menu").innerText();
    check(`${width}: в списке одобрение, отклонение с комментарием и история`, menu.includes("Отметка «Барселона» одобрена и показана на карте") && menu.includes("Отметка «Мадрид» отклонена") && menu.includes("Комментарий: Город указан неточно") && menu.includes("История о роде Суановых принята"));
    check(`${width}: в списке нет длинного тире`, !menu.includes("—"));
    await page.screenshot({ path: `${SHOTS}/kolokolchik-${width}.png` });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    const after = await page.locator(".notification-bell .unread-dot").count();
    check(`${width}: после просмотра цифра пропадает`, after === 0);
  }
  await page.unroute("**/_serverFn/**");

  // ---------- Ссылки настроек ----------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/profile`);
  await page.waitForSelector(".kab-footer", { timeout: 30000 });
  await page.locator(".kab-footer").getByRole("button", { name: "Видимость на карте" }).click();
  await page.waitForSelector("#settings-visibility", { timeout: 10000 });
  check("«Видимость на карте» ведёт к переключателю", new URL(page.url()).searchParams.get("edit") === "visibility");
  await page.getByRole("button", { name: "Мой род" }).click();
  await page.waitForSelector(".kab-hero", { timeout: 10000 });
  check("из настроек назад в кабинет", new URL(page.url()).search === "");
  const rootHref = await page.getByRole("link", { name: "Фамилии одного корня" }).getAttribute("href");
  check("«Фамилии одного корня» ведёт на раздел родословной", rootHref?.includes("tab=tree") && rootHref.endsWith("#odnogo-kornya"), rootHref ?? "");

  // ---------- С новыми входящими (подставленный ответ getInbox) ----------
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86400000);
  const fake = [
    { id: "00000000-0000-4000-8000-000000000001", initiator_id: "00000000-0000-4000-8000-0000000000a1", recipient_id: userId, status: "pending", updated_at: now.toISOString(), declined_at: null, peer_id: "00000000-0000-4000-8000-0000000000a1", name: "Тестовый участник", family: "Суановы", city: "", avatar_path: null, blocked: false, banned: false, last_body: "Проверочный запрос", unread: 1, avatarUrl: null },
    { id: "00000000-0000-4000-8000-000000000002", initiator_id: userId, recipient_id: "00000000-0000-4000-8000-0000000000b2", status: "accepted", updated_at: yesterday.toISOString(), declined_at: null, peer_id: "00000000-0000-4000-8000-0000000000b2", name: "Второй тестовый участник", family: "Дзагоевы", city: "", avatar_path: null, blocked: false, banned: false, last_body: "Проверочное сообщение", unread: 1, avatarUrl: null },
  ];
  await page.route("**/_serverFn/**", async (route) => {
    // getInbox узнаём по ответу (строки диалогов с peer_id и last_body). Чтобы ответ был не пустым, у тестового
    // аккаунта всегда есть настоящий запрос от второго тестового аккаунта (brutusag5545+2), его не удаляем.
    const response = await route.fetch();
    const text = await response.text();
    if (!(isFn(route, "getInbox") || (text.includes('"peer_id"') && text.includes('"last_body"')))) return route.fulfill({ response, body: text });
    return route.fulfill({ response, body: inboxResponse(fake) });
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${BASE}/profile`);
    await page.waitForSelector(".kab-inbox", { timeout: 30000 });
    await page.waitForSelector(".kab-line .kabinet-line", { timeout: 30000 });
    await page.waitForTimeout(3500);
    const inbox = await page.locator(".kab-inbox").innerText();
    check(`${width}: «Входящие · 2 новых»`, inbox.includes("Входящие · 2 новых"));
    check(`${width}: запрос с «Принять» и «Отклонить»`, inbox.includes("из рода Суановых хочет познакомиться") && inbox.includes("Принять") && inbox.includes("Отклонить"));
    check(`${width}: сообщение с «Ответить»`, inbox.includes("«Проверочное сообщение»") && inbox.includes("Ответить"));
    const bell = await page.locator(".notification-bell .unread-dot").innerText().catch(() => "");
    check(`${width}: красная цифра у колокольчика`, bell === "2", bell);
    if (width === 390) {
      const order = await page.evaluate(() => {
        const hero = document.querySelector(".kab-hero")?.getBoundingClientRect().bottom ?? 0;
        const inbox = document.querySelector(".kab-inbox")?.getBoundingClientRect().top ?? 0;
        const rod = document.querySelector(".kab-rod")?.getBoundingClientRect().top ?? 0;
        return hero <= inbox && inbox < rod;
      });
      check("390: «Входящие» сразу под шапкой", order);
      const full = await page.evaluate(() => {
        const button = document.querySelector(".kab-inbox-actions .kab-btn");
        const card = document.querySelector(".kab-inbox");
        return button && card ? button.getBoundingClientRect().width / card.getBoundingClientRect().width : 0;
      });
      check("390: кнопки во всю ширину", full > 0.4, `доля ${full.toFixed(2)} на кнопку из двух`);
    }
    await page.screenshot({ path: `${SHOTS}/kabinet-s-vhodyashchimi-${width}.png`, fullPage: true });
  }
  await page.unroute("**/_serverFn/**");
  check("нет ошибок страницы", errors.length === 0, errors.join(" | "));
} catch (error) {
  check("сценарий", false, clean(error?.stack ?? error));
} finally {
  if (token && userId && snapshot) {
    const restored = await rest(token, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify(snapshot.profile) });
    await rest(token, `user_lineage_people?owner_id=eq.${userId}`, { method: "DELETE" });
    if (snapshot.lines.length)
      await rest(token, "user_lineage_people", { method: "POST", body: JSON.stringify(snapshot.lines.map((row) => ({ ...row, owner_id: userId }))) });
    const after = await rest(token, `profiles?id=eq.${userId}&select=${PROFILE_FIELDS}`);
    const left = await rest(token, `user_lineage_people?select=generation&owner_id=eq.${userId}`);
    check(
      "аккаунт возвращён в исходное состояние",
      restored.status === 200 && JSON.stringify(after.body?.[0]) === JSON.stringify(snapshot.profile) && (left.body ?? []).length === snapshot.lines.length,
    );
  }
  await browser.close();
  const failed = results.filter((item) => !item.ok);
  log(failed.length ? `ИТОГ: не прошло ${failed.length} из ${results.length}` : `ИТОГ: все ${results.length} проверок прошли`);
  process.exit(failed.length ? 1 : 0);
}
