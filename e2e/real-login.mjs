// Проверки с настоящим входом тестового аккаунта (docs/pravila-ironkarta.md, п. 7).
//
// Запуск (пароль берётся из Связки ключей macOS при запуске и никуда не пишется):
//   IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//     node e2e/real-login.mjs [https://www.ossetia.live]
//
// Сценарии: вход по почте с возвратом на /my-line → сохранение «Моей линии» → переход на родословную
// с подсветкой; профиль; гость линию не видит; «Удалить мою линию». В конце аккаунт возвращается
// в исходное состояние (профиль и строки линии), даже если проверка упала.
// Трассировка и видео выключены: в них попали бы введённые значения.

import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "https://www.ossetia.live").replace(/\/$/, "");
const EMAIL = "brutusag5545@gmail.com";
const FAMILY = { name: "Суановы", slug: "suanovy" };
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: запускайте с IRONKARTA_TEST_PASSWORD из Связки ключей (см. начало файла).");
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

/** Ни одна строка в выводе не содержит пароль. */
const clean = (value) => String(value).split(PASSWORD).join("***");
const log = (...parts) => console.log(clean(parts.join(" ")));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  log(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`);
};
const ms = (from) => `${((Date.now() - from) / 1000).toFixed(1)} с`;

async function rest(token, path, init = {}) {
  const response = await fetch(`${SUPABASE}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...init.headers,
    },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const PROFILE_FIELDS = "display_name,family_name,country,city,show_on_map,allow_messages,email_notifications";
const LINE_FIELDS =
  "generation,given_name,patronymic,birth_year,death_year,is_living,place,note,evidence_kind,evidence_url";

/** Имя serverFn из адреса /_serverFn/<base64>, чтобы в разборе задержки было видно, что это. */
function requestName(url) {
  const u = new URL(url);
  if (u.pathname.startsWith("/_serverFn/")) {
    const raw = Buffer.from(decodeURIComponent(u.pathname.split("/")[2]), "base64").toString();
    const file = raw.match(/"file":"([^"]+)"/)?.[1]?.split("/").pop()?.split("?")[0] ?? "?";
    const name = raw.match(/"export":"([^"]+)"/)?.[1]?.replace(/_createServerFn_handler$/, "") ?? "";
    return `serverFn ${file}#${name}`;
  }
  return `${u.host === new URL(BASE).host ? "" : u.host}${u.pathname}`.slice(0, 90);
}

async function login(page, returnTo) {
  await page.goto(`${BASE}${returnTo}`);
  await page.waitForURL((url) => url.pathname === "/auth", { timeout: 15000 });
  const redirected = new URL(page.url()).searchParams.get("returnTo");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  const started = Date.now();
  await page.click('form button[type="submit"]');
  await page.waitForURL((url) => url.pathname !== "/auth", { timeout: 20000 });
  return { redirected, took: ms(started) };
}

const token = async (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.access_token ?? null, STORAGE_KEY);

const browser = await chromium.launch();
let userToken = null;
let userId = null;
let snapshot = null;
try {
  // ---------- Вход ----------
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(clean(error.message)));

  const first = await login(page, "/my-line");
  userToken = await token(page);
  userId = userToken ? JSON.parse(Buffer.from(userToken.split(".")[1], "base64url").toString()).sub : null;
  check("гость на /my-line отправлен на вход с адресом возврата", first.redirected === "/my-line", `returnTo=${first.redirected}`);
  check("вход по почте", Boolean(userToken), `за ${first.took}`);

  // ---------- Исходное состояние ----------
  const profile = await rest(userToken, `profiles?id=eq.${userId}&select=${PROFILE_FIELDS}`);
  const lines = await rest(userToken, `user_lineage_people?select=${LINE_FIELDS}&order=generation`);
  snapshot = { profile: profile.body?.[0], lines: lines.body ?? [] };
  log(`исходно: фамилия «${snapshot.profile?.family_name ?? ""}», поколений в линии ${snapshot.lines.length}`);

  // Для проверки нужен заполненный профиль: фамилия, страна и город (с 22.12 без них вход уводит в заполнение профиля).
  // PATCH через REST точку на карте не ставит; в конце профиль возвращается как был.
  if (snapshot.profile?.family_name !== FAMILY.name || !snapshot.profile?.display_name || !snapshot.profile?.country || !snapshot.profile?.city) {
    const patch = await rest(userToken, `profiles?id=eq.${userId}`, {
      method: "PATCH",
      body: JSON.stringify({
        family_name: FAMILY.name,
        display_name: snapshot.profile?.display_name || "Тест",
        country: snapshot.profile?.country || "Россия",
        city: snapshot.profile?.city || "Владикавказ",
      }),
    });
    check("профиль на время проверки: фамилия Суановы, страна и город", patch.status === 200, `HTTP ${patch.status}`);
  }
  if (snapshot.lines.length) await rest(userToken, `user_lineage_people?owner_id=eq.${userId}`, { method: "DELETE" });

  // Повторный вход: теперь с заполненным профилем должен вернуть именно на /my-line.
  await ctx.clearCookies();
  await page.evaluate(() => localStorage.clear());
  const second = await login(page, "/my-line");
  check("после входа возврат на /my-line", new URL(page.url()).pathname === "/my-line", `${new URL(page.url()).pathname} за ${second.took}`);
  userToken = await token(page);

  // ---------- Сохранение линии ----------
  await page.waitForSelector(".my-line-person", { timeout: 15000 });
  const names = ["Тест", "Тестовый отец", "Тестовый дед"];
  for (const [i, name] of names.entries())
    await page.locator(".my-line-person").nth(i).locator("input").first().fill(name);

  const timeline = [];
  const started = Date.now();
  page.on("requestfinished", async (request) => {
    const timing = request.timing();
    timeline.push({
      name: requestName(request.url()),
      start: (timing.startTime - started) / 1000,
      took: timing.responseEnd > 0 ? timing.responseEnd / 1000 : null,
    });
  });
  await page.getByRole("button", { name: "Сохранить линию" }).click();
  await page.waitForURL((url) => url.pathname === `/surname/${FAMILY.slug}`, { timeout: 20000 });
  const tUrl = ms(started);
  check("после сохранения переход на родословную", new URL(page.url()).searchParams.get("tab") === "tree", `${page.url().replace(BASE, "")} через ${tUrl}`);
  await page.waitForSelector(".rodo-myline", { timeout: 20000 });
  const tCard = ms(started);
  const flashed = await page.waitForSelector(".is-line-flash", { timeout: 5000 }).then(() => true, () => false);
  const tFlash = ms(started);
  check("подсветка линии", flashed, `карточка через ${tCard}, подсветка через ${tFlash}`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/e2e-save-flash-390.png` });
  const card = await page.locator(".rodo-myline").innerText();
  check("в карточке все записанные поколения", names.every((name) => card.includes(name)));
  check("ссылка «Изменить» ведёт в редактор", (await page.locator(".rodo-myline-edit").getAttribute("href")) === "/my-line");
  await page.waitForTimeout(3500);
  check("подсветка погасла", (await page.locator(".is-line-flash, .rodo-myline.is-flash").count()) === 0);
  log("запросы после «Сохранить» (старт → длительность):");
  for (const item of timeline.sort((a, b) => a.start - b.start).filter((item) => item.took === null || item.took > 0.25))
    log(`   +${item.start.toFixed(2)} с  ${item.took === null ? "?" : `${item.took.toFixed(2)} с`}  ${item.name}`);

  // ---------- Профиль ----------
  await page.goto(`${BASE}/profile`);
  const summary = await page.locator(".kab-line").innerText({ timeout: 30000 }).catch(() => "");
  check("кабинет: карточка «Моя линия»", names.every((name) => summary.includes(name)), summary.split("\n")[0]);

  // ---------- Гость ----------
  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await guestCtx.newPage();
  await guest.goto(`${BASE}/surname/${FAMILY.slug}?tab=tree`);
  await guest.waitForSelector(".rodo-figure", { timeout: 20000 });
  await guest.waitForTimeout(1500);
  const guestText = await guest.locator("main").innerText();
  check("гость не видит карточку «Моя линия»", (await guest.locator(".rodo-myline").count()) === 0);
  check("гость не видит имён из линии", !names.slice(1).some((name) => guestText.includes(name)));
  await guestCtx.close();
  const anon = await rest(null, `user_lineage_people?select=given_name&owner_id=eq.${userId}`);
  check("API без входа не отдаёт линию", anon.status === 401 || (Array.isArray(anon.body) && anon.body.length === 0), `HTTP ${anon.status}`);

  // ---------- Удалить мою линию ----------
  // «Опасная зона» с удалением открывается в режиме редактирования профиля.
  await page.getByRole("button", { name: "Редактировать профиль" }).first().click();
  await page.getByRole("button", { name: "Удалить мою линию" }).click();
  await page.getByRole("button", { name: "Да, удалить линию" }).click();
  await page.getByText("Линия удалена").first().waitFor({ timeout: 10000 });
  const left = await rest(userToken, `user_lineage_people?select=generation&owner_id=eq.${userId}`);
  check("«Удалить мою линию» стёрла все поколения", Array.isArray(left.body) && left.body.length === 0, `осталось ${left.body?.length}`);
  check(
    "в профиле снова «Записать линию»",
    await page.getByRole("link", { name: "Записать линию" }).waitFor({ timeout: 10000 }).then(() => true, () => false),
  );
  check("нет ошибок на страницах", pageErrors.length === 0, pageErrors.join(" | "));
  await ctx.close();

  // ---------- Подсветка на компьютере ----------
  const wide = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desk = await wide.newPage();
  await login(desk, "/my-line");
  await desk.waitForSelector(".my-line-person", { timeout: 15000 });
  await desk.locator(".my-line-person").nth(0).locator("input").first().fill("Тест");
  const t1440 = Date.now();
  await desk.getByRole("button", { name: "Сохранить линию" }).click();
  const flashed1440 = await desk.waitForSelector(".is-line-flash", { timeout: 20000 }).then(() => true, () => false);
  check("1440: переход и подсветка", flashed1440, `через ${ms(t1440)}`);
  await desk.waitForTimeout(600);
  await desk.screenshot({ path: `${SHOTS}/e2e-save-flash-1440.png` });
  userToken = (await token(desk)) ?? userToken;
  await wide.close();
} catch (error) {
  check("сценарий дошёл до конца", false, clean(error?.message ?? error).split("\n")[0]);
} finally {
  // ---------- Возврат в исходное состояние ----------
  if (userToken && userId && snapshot) {
    await rest(userToken, `user_lineage_people?owner_id=eq.${userId}`, { method: "DELETE" });
    if (snapshot.lines.length)
      await rest(userToken, "user_lineage_people", { method: "POST", body: JSON.stringify(snapshot.lines.map((row) => ({ ...row, owner_id: userId }))) });
    if (snapshot.profile)
      await rest(userToken, `profiles?id=eq.${userId}`, { method: "PATCH", body: JSON.stringify(snapshot.profile) });
    const after = await rest(userToken, `profiles?id=eq.${userId}&select=${PROFILE_FIELDS}`);
    const afterLines = await rest(userToken, `user_lineage_people?select=${LINE_FIELDS}&order=generation`);
    check(
      "аккаунт возвращён в исходное состояние",
      JSON.stringify(after.body?.[0]) === JSON.stringify(snapshot.profile) &&
        JSON.stringify(afterLines.body) === JSON.stringify(snapshot.lines),
    );
    await fetch(`${SUPABASE}/auth/v1/logout?scope=global`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${userToken}` } });
  }
  await browser.close();
  const failed = results.filter((result) => !result.ok);
  log(failed.length ? `\nНе прошло: ${failed.length} из ${results.length}` : `\nВсё прошло: ${results.length} проверок`);
  process.exitCode = failed.length ? 1 : 0;
}
