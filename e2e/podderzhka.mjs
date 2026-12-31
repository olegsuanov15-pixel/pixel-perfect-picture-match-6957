// Поддержка: ответ пользователю и переписка (задание 31.12.2026, docs/pravila-ironkarta.md п. 4 и 7).
//
// Два режима.
//
// 1) Экраны (до вливания, на dev-сервере `npx vite dev`): ответы серверных функций поддержки подставные,
//    в базу ничего не пишется. Вход настоящим тестовым аккаунтом brutusag5545.
//      IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//        node e2e/podderzhka.mjs http://localhost:5310
//    Проверяется: счётчик новых на вкладке «Поддержка», фильтр по статусу, новые сверху, дубли одним обращением,
//    «Ответить» открывает поле и «Отправить», «Заблокировать» серой ссылкой в стороне и с подтверждением
//    «Точно заблокировать?» (подтверждение отменяется), «Мои обращения» с вопросом и ответом и ответ на ответ,
//    колокольчик «Поддержка ответила». 1440 и 390, ошибок JavaScript нет.
//
// 2) Живой (после миграции и выкладки, на живом сайте): настоящая переписка.
//      MODE=zhivoy IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//        IRONKARTA_TEST_PASSWORD_2="$(security find-generic-password -s ironkarta-test-2 -a test-login -w)" \
//        RESEND_API_KEY="$(security find-generic-password -s ironkarta-resend -a resend -w)" \
//        node e2e/podderzhka.mjs https://www.ossetia.live
//    brutusag5545 пишет в поддержку, brutusag5545+2 (на время проверки с ролью moderator) отвечает,
//    письмо проверяется по Resend API (если есть ключ в Связке ключей), ответ виден в колокольчике и в «Моих обращениях»,
//    пользователь отвечает, модератор видит всю переписку. В конце обращение закрывается.
// Пароли и ключ берутся из Связки ключей при запуске, никуда не пишутся и не выводятся.
// Скриншоты: ~/Desktop/ironkarta-podderzhka/.

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "http://localhost:5310").replace(/\/$/, "");
const MODE = process.env.MODE === "zhivoy" ? "zhivoy" : "ekrany";
const USER = "brutusag5545@gmail.com";
const STAFF = "brutusag5545+2@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
const PASSWORD_2 = process.env.IRONKARTA_TEST_PASSWORD_2 ?? "";
const RESEND = process.env.RESEND_API_KEY ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
delete process.env.IRONKARTA_TEST_PASSWORD_2;
delete process.env.RESEND_API_KEY;
if (!PASSWORD || (MODE === "zhivoy" && !PASSWORD_2)) {
  console.error("Нет пароля: запускайте с паролями из Связки ключей (см. начало файла).");
  process.exit(2);
}
const SHOTS = `${homedir()}/Desktop/ironkarta-podderzhka`;
mkdirSync(SHOTS, { recursive: true });
const secrets = [PASSWORD, PASSWORD_2, RESEND].filter(Boolean);
const clean = (value) => secrets.reduce((text, secret) => text.split(secret).join("***"), String(value));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(clean(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`));
};

function seroval(value, counter = { i: 0 }) {
  if (value === null || value === undefined) return { t: 2, s: 0 };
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
function fnName(route) {
  try {
    return Buffer.from(decodeURIComponent(new URL(route.request().url()).pathname.split("/")[2]), "base64").toString();
  } catch {
    return "";
  }
}

async function login(page, email, password) {
  await page.goto(`${BASE}/profile`);
  await page.waitForURL((url) => url.pathname === "/auth", { timeout: 40000 });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('form button[type="submit"]');
  await page.waitForURL((url) => url.pathname !== "/auth", { timeout: 40000 });
}

const now = Date.now();
const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// Подставные данные: два дубля (как у a8ffcf46), отвеченное и закрытое.
const THREADS = [
  { id: U(1), ids: [U(1), U(2)], userId: U(91), body: "Здравствуйте! Не могу отметить место на карте. Подскажите, как это сделать?", status: "open", createdAt: ago(30), lastAt: ago(29), copies: 2, replies: [], who: "Тестовый участник" },
  { id: U(3), ids: [U(3)], userId: U(92), body: "Как поменять фамилию в профиле?", status: "answered", createdAt: ago(300), lastAt: ago(200), copies: 1, who: "Второй участник", replies: [
    { id: U(31), message_id: U(3), from_staff: true, body: "В профиле нажмите «Редактировать профиль» и выберите фамилию из подсказки.", created_at: ago(250), email_status: "sent", read_at: null },
    { id: U(32), message_id: U(3), from_staff: false, body: "Спасибо, а если её нет в подсказке?", created_at: ago(220), email_status: "none", read_at: null },
    { id: U(33), message_id: U(3), from_staff: true, body: "Тогда напишите фамилию целиком, мы проверим её по источникам.", created_at: ago(200), email_status: "sent", read_at: null },
  ] },
  { id: U(4), ids: [U(4)], userId: U(93), body: "Старый вопрос, уже решён.", status: "closed", createdAt: ago(3000), lastAt: ago(2900), copies: 1, replies: [], who: "" },
];
const MINE = [
  { id: U(5), ids: [U(5)], userId: U(91), body: "Не приходит письмо для входа.", status: "answered", createdAt: ago(120), lastAt: ago(60), copies: 1, replies: [
    { id: U(51), message_id: U(5), from_staff: true, body: "Проверьте папку «Спам»: письмо приходит с noreply@ossetia.live.", created_at: ago(60), read_at: null },
  ] },
];

async function ekrany() {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, USER, PASSWORD);
  const sent = [];
  await page.route("**/_serverFn/**", async (route) => {
    const name = fnName(route);
    const fake = (result) => route.fulfill({ status: 200, contentType: "application/json", headers: { "x-tss-serialized": "true" }, body: fnResponse(result) });
    if (name.includes("getModeration")) return fake({ allowed: true, marks: [], total: 0, status: "pending" });
    if (name.includes("getSupportInbox")) return fake({ isAdmin: true, reviews: [], threads: THREADS, bans: [] });
    if (name.includes("getMySupport")) return fake({ threads: MINE });
    if (name.includes("markMySupportRead")) return fake({ saved: true });
    if (name.includes("replySupportMessage") || name.includes("replyMySupport") || name.includes("banParticipant") || name.includes("closeSupportMessage")) {
      sent.push(name);
      return fake({ saved: true, email: "sent" });
    }
    if (name.includes("getNotifications")) return fake({ events: [{ id: `support:${U(51)}`, kind: "support", status: "unread", place: "", note: "", at: ago(60), family: null }], pending: { marks: 0, stories: 0, reports: 0, support: 1 } });
    return route.continue();
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    // --- админка ---
    await page.goto(`${BASE}/admin`);
    const tab = page.getByRole("tab", { name: /Поддержка/ });
    await tab.waitFor({ timeout: 40000 });
    await page.waitForTimeout(800);
    check(`${width}: счётчик новых на вкладке «Поддержка»`, (await tab.innerText()).replace(/\s+/g, "").includes("Поддержка1"), await tab.innerText());
    await tab.click();
    const first = page.locator(".support-thread").first();
    await first.waitFor({ timeout: 20000 });
    check(`${width}: по умолчанию «Новые», дубли одним обращением`, (await page.locator(".support-thread").count()) === 1 && (await first.innerText()).includes("отправлено 2 раза"));
    await page.getByRole("button", { name: /^Все · 3/ }).click();
    const statuses = await page.locator(".support-thread .support-status").allInnerTexts();
    check(`${width}: фильтр «Все»: новые сверху, закрытые внизу`, statuses.join(",") === "новое,отвечено,закрыто", statuses.join(","));
    const answered = page.locator(".support-thread").nth(1);
    check(`${width}: видна вся переписка`, (await answered.locator(".support-bubble").count()) === 4 && (await answered.innerText()).includes("письмо отправлено"));
    await page.getByRole("button", { name: /^Новые/ }).click();
    const ban = first.locator(".support-ban");
    const reply = first.getByRole("button", { name: "Ответить" });
    const banBox = await ban.boundingBox();
    const replyBox = await reply.boundingBox();
    const color = await ban.evaluate((el) => getComputedStyle(el).color);
    const gap = banBox && replyBox ? Math.hypot(banBox.x - replyBox.x, banBox.y - replyBox.y) : 0;
    check(`${width}: «Заблокировать» серая ссылка в стороне от «Ответить»`, gap > 120 && /rgb\((1[01]\d), (10\d|9\d), (9\d|8\d)\)/.test(color), `${Math.round(gap)} px, ${color}`);
    let dialogText = "";
    page.once("dialog", (dialog) => {
      dialogText = dialog.message();
      void dialog.dismiss();
    });
    await ban.click();
    await page.waitForTimeout(300);
    check(`${width}: подтверждение «Точно заблокировать?», отмена ничего не делает`, dialogText.startsWith("Точно заблокировать?") && !sent.includes("banParticipant"), dialogText);
    await reply.click();
    const box = first.locator("textarea");
    check(`${width}: «Ответить» открывает поле и «Отправить»`, (await box.count()) === 1 && (await first.getByRole("button", { name: "Отправить" }).count()) === 1);
    await box.fill("Нажмите «Добавить свою точку» внизу карты.");
    await page.screenshot({ path: `${SHOTS}/admin-${width}.png`, fullPage: true });
    await first.getByRole("button", { name: "Отправить" }).click();
    await page.waitForTimeout(500);
    check(`${width}: «Отправить» вызывает ответ поддержки`, sent.some((name) => name.includes("replySupportMessage")), sent.join(","));
    // --- пользователь ---
    await page.goto(`${BASE}/support`);
    const mine = page.locator(".my-support .support-thread").first();
    await mine.waitFor({ timeout: 30000 });
    const text = await mine.innerText();
    check(`${width}: «Мои обращения»: вопрос и ответ`, text.includes("Не приходит письмо") && text.includes("Ответ поддержки") && text.includes("папку «Спам»"));
    await mine.getByRole("button", { name: "Ответить" }).click();
    await mine.locator("textarea").fill("Нашёл, спасибо!");
    await page.screenshot({ path: `${SHOTS}/polzovatel-${width}.png`, fullPage: true });
    await mine.getByRole("button", { name: "Отправить" }).click();
    await page.waitForTimeout(500);
    check(`${width}: пользователь отвечает на ответ`, sent.some((name) => name.includes("replyMySupport")));
    await page.goto(`${BASE}/profile`);
    const card = page.locator('section[aria-label="Мои обращения"]');
    await card.waitFor({ timeout: 30000 }).catch(() => {});
    if (!(await card.count())) await page.screenshot({ path: `${SHOTS}/profil-net-${width}.png`, fullPage: true });
    check(`${width}: в профиле «Мои обращения» с ответом`, (await card.count()) > 0 && (await card.innerText()).includes("папку «Спам»"));
    await page.screenshot({ path: `${SHOTS}/profil-${width}.png` });
    const bell = page.locator(".notification-bell").first();
    await bell.click();
    const item = page.locator(".bell-item", { hasText: "Поддержка ответила" });
    await item.waitFor({ timeout: 10000 }).catch(() => {});
    check(`${width}: колокольчик «Поддержка ответила на ваше обращение»`, (await item.count()) > 0);
    await page.screenshot({ path: `${SHOTS}/kolokolchik-${width}.png` });
    await page.keyboard.press("Escape");
  }
  check("ошибок JavaScript нет", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

async function zhivoy() {
  const browser = await chromium.launch();
  const errors = [];
  const userCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const user = await userCtx.newPage();
  const staff = await staffCtx.newPage();
  for (const page of [user, staff]) page.on("pageerror", (error) => errors.push(error.message));
  const mark = `проверка e2e ${new Date().toISOString().slice(0, 16)}`;
  // 1. пользователь пишет
  await login(user, USER, PASSWORD);
  await user.goto(`${BASE}/support`);
  await user.locator("textarea").first().fill(`Тест поддержки (${mark}). Как поставить точку?`);
  await user.getByRole("button", { name: "Отправить" }).first().click();
  await user.getByText("Сообщение отправлено").waitFor({ timeout: 30000 });
  check("пользователь написал в поддержку", true);
  // 2. сотрудник отвечает
  await login(staff, STAFF, PASSWORD_2);
  await staff.goto(`${BASE}/admin`);
  const tab = staff.getByRole("tab", { name: /Поддержка/ });
  const supportOnly = staff.locator(".support-admin");
  if (await tab.count()) await tab.click();
  await supportOnly.waitFor({ timeout: 40000 });
  const thread = staff.locator(".support-thread", { hasText: mark }).first();
  await thread.waitFor({ timeout: 30000 });
  check("сотрудник видит новое обращение", (await thread.locator(".support-status").innerText()) === "новое");
  await thread.getByRole("button", { name: "Ответить" }).click();
  await thread.locator("textarea").fill(`Ответ поддержки (${mark}): нажмите «Добавить свою точку».`);
  await thread.getByRole("button", { name: "Отправить" }).click();
  // Отвеченное уходит из «Новых» в «Отвечено».
  await thread.waitFor({ state: "detached", timeout: 30000 });
  await staff.getByRole("button", { name: /^Отвечено/ }).click();
  const answered = staff.locator(".support-thread", { hasText: mark }).first();
  await answered.waitFor({ timeout: 20000 });
  const note = await answered.locator(".support-bubble.is-staff small").first().innerText();
  check("ответ сохранён, статус «отвечено»", (await answered.locator(".support-status").innerText()) === "отвечено", note);
  check("письмо отправлено (по отметке в админке)", note.includes("письмо отправлено"), note);
  await staff.screenshot({ path: `${SHOTS}/zhivoy-admin-otvet.png`, fullPage: true });
  // 3. письмо в Resend
  if (RESEND) {
    const list = await fetch("https://api.resend.com/emails?limit=10", { headers: { Authorization: `Bearer ${RESEND}` } }).then((r) => r.json()).catch(() => null);
    const email = list?.data?.find((item) => item.subject === "Ответ поддержки Иронкарты" && (item.to ?? []).includes(USER));
    check("Resend: письмо «Ответ поддержки Иронкарты» пользователю", Boolean(email), email ? `${email.last_event} · ${email.created_at}` : "не найдено");
  } else {
    check("Resend: ключа в Связке ключей нет, письмо проверяется в журнале Resend вручную", true);
  }
  // 4. пользователь видит ответ: колокольчик и «Мои обращения»
  await user.goto(`${BASE}/profile`);
  await user.waitForTimeout(2000);
  await user.locator(".notification-bell").first().click();
  const bellItem = user.locator(".bell-item", { hasText: "Поддержка ответила" });
  await bellItem.first().waitFor({ timeout: 20000 }).catch(() => {});
  check("ответ в колокольчике", (await bellItem.count()) > 0);
  await user.screenshot({ path: `${SHOTS}/zhivoy-kolokolchik.png` });
  await user.keyboard.press("Escape");
  const card = user.locator('section[aria-label="Мои обращения"]');
  check("ответ в профиле, «Мои обращения»", (await card.count()) > 0 && (await card.innerText()).includes(mark));
  await user.goto(`${BASE}/support`);
  const mine = user.locator(".my-support .support-thread", { hasText: mark }).first();
  await mine.waitFor({ timeout: 30000 });
  // 5. пользователь отвечает
  await mine.getByRole("button", { name: "Ответить" }).click();
  await mine.locator("textarea").fill(`Спасибо (${mark}), получилось.`);
  await mine.getByRole("button", { name: "Отправить" }).click();
  await user.waitForTimeout(2500);
  await user.screenshot({ path: `${SHOTS}/zhivoy-polzovatel.png`, fullPage: true });
  // 6. сотрудник видит всю переписку, обращение снова «новое»
  await staff.reload();
  if (await tab.count()) await tab.click();
  const again = staff.locator(".support-thread", { hasText: mark }).first();
  await again.waitFor({ timeout: 30000 });
  const bubbles = await again.locator(".support-bubble").allInnerTexts();
  check("сотрудник видит всю переписку (вопрос, ответ, ответ пользователя)", bubbles.length === 3 && bubbles[2].includes("получилось"), `${bubbles.length} сообщений`);
  check("после ответа пользователя обращение снова «новое»", (await again.locator(".support-status").innerText()) === "новое");
  await staff.screenshot({ path: `${SHOTS}/zhivoy-admin-perepiska.png`, fullPage: true });
  // Тестовое обращение закрывается, чтобы не висело в новых.
  await again.getByRole("button", { name: "Закрыть" }).click();
  await staff.waitForTimeout(1500);
  check("ошибок JavaScript нет", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
}

try {
  if (MODE === "zhivoy") await zhivoy();
  else await ekrany();
} catch (error) {
  check("сценарий дошёл до конца", false, clean(error instanceof Error ? error.message : error));
}
const failed = results.filter((item) => !item.ok);
console.log(failed.length ? `Не прошло: ${failed.length}` : "Всё прошло");
console.log(`Скриншоты: ${SHOTS}`);
process.exit(failed.length ? 1 : 0);
