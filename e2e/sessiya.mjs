// Проверка входа при истёкшей и испорченной сессии (отчёт docs/otchet-2026-12-12-vhod.md).
// Запуск: IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" node e2e/sessiya.mjs [САЙТ] [ПАПКА_СКРИНШОТОВ]
// Сценарии на «Мой род» (/profile), «Сообщения», «Моя линия»:
//   обычный вход; access token истёк (expires_at в прошлом, refresh живой);
//   токен испорчен, а браузер считает его живым (как после сна вкладки или сбитых часов);
//   refresh token удалён или отозван. Пароль не выводится; сессии тестового аккаунта.
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
const BASE = (process.argv[2] ?? "https://www.ossetia.live").replace(/\/$/, "");
const SHOTS = process.argv[3]; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? ""; delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) { console.error("Нет пароля"); process.exit(2); }
const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n").filter((l) => l.includes("="))
  .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
const SUPA = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY, SK = `sb-${env.VITE_SUPABASE_PROJECT_ID}-auth-token`;
const clean = (v) => String(v).split(PASSWORD).join("***");
async function fresh() {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "brutusag5545@gmail.com", password: PASSWORD }) });
  if (!r.ok) throw new Error("вход не удался " + r.status);
  return r.json();
}
const now = () => Math.floor(Date.now() / 1000);
const spoil = (jwt) => { const [h, p, s] = jwt.split("."); return [h, p, s.slice(0, -4) + (s.endsWith("AAAA") ? "BBBB" : "AAAA")].join("."); };
const CASES = {
  "обычный вход": (s) => s,
  "access token истёк, refresh живой": (s) => ({ ...s, expires_at: now() - 120 }),
  "токен испорчен, браузер считает живым": (s) => ({ ...s, access_token: spoil(s.access_token), expires_at: now() + 3000 }),
  "токен испорчен и refresh удалён": (s) => ({ ...s, access_token: spoil(s.access_token), expires_at: now() + 3000, refresh_token: "" }),
  "истёк и refresh отозван": (s) => ({ ...s, expires_at: now() - 120, refresh_token: "otozvan0000" }),
};
const PAGES = ["/profile", "/messages", "/my-line"];
const ENGLISH = /Unauthorized|Invalid token|Bearer|JWT|refresh|Error:/i;
const browser = await chromium.launch();
const results = [];
for (const [name, make] of Object.entries(CASES)) for (const path of PAGES) for (const width of [1440, 390]) {
  if (width === 1440 && path !== "/profile") continue;
  const s = await fresh();
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
  await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem("__seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("__seeded", "1"); } }, [SK, JSON.stringify(make(s))]);
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(clean(e.message)));
  await page.goto(`${BASE}${path}`); await page.waitForTimeout(6000);
  const text = clean(await page.locator("body").innerText());
  const url = new URL(page.url());
  const bad = text.match(ENGLISH)?.[0];
  const loaded = !/Не удалось загрузить данные/.test(text) && url.pathname === path;
  const expired = /Сессия истекла, войдите снова/.test(text) && (url.pathname !== "/auth" || url.searchParams.get("returnTo")?.includes(path));
  const want = name.includes("refresh удалён") || name.includes("refresh отозван") ? expired : loaded;
  const ok = !bad && want && errors.length === 0;
  const where = loaded ? "страница открылась" : expired ? `«Сессия истекла» → ${url.pathname}${url.search}` : `${url.pathname}: ${text.slice(0, 160).replace(/\n/g, " | ")}`;
  results.push({ name, path, width, ok });
  console.log(`${ok ? "✓" : "✗"} ${name} · ${path} · ${width} · ${where}${bad ? ` · английский текст: «${bad}»` : ""}${errors.length ? " · ошибки JS: " + errors.join("; ") : ""}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[ ,]+/g, "-")}${path.replace(/\//g, "-")}-${width}.png`, fullPage: false });
  await ctx.close();
}
// Открытая вкладка: страница загрузилась, потом токен «протух» (как после сна вкладки или при отстающих часах),
// и React Query перезапрашивает данные при возврате на вкладку.
const LIVE = {
  "открытая вкладка: токен испорчен, refresh живой": (v) => ({ ...v, access_token: spoil(v.access_token), expires_at: now() + 3000 }),
  "открытая вкладка: токен испорчен, refresh отозван": (v) => ({ ...v, access_token: spoil(v.access_token), expires_at: now() + 3000, refresh_token: "otozvan0000" }),
};
for (const [name, make] of Object.entries(LIVE)) for (const path of PAGES) for (const width of [1440, 390]) {
  if (width === 1440 && path !== "/profile") continue;
  const s = await fresh();
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
  await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem("__seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("__seeded", "1"); } }, [SK, JSON.stringify(s)]);
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(clean(e.message)));
  await page.goto(`${BASE}${path}`); await page.waitForTimeout(5000);
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), SK);
  if (stored) await page.evaluate(([k, v]) => localStorage.setItem(k, v), [SK, JSON.stringify(make(stored))]);
  // возврат на вкладку: React Query перезапрашивает данные
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(6000);
  const text = clean(await page.locator("body").innerText());
  const url = new URL(page.url());
  const bad = text.match(ENGLISH)?.[0];
  const loaded = !/Не удалось загрузить данные|Сессия истекла/.test(text) && url.pathname === path;
  const expired = /Сессия истекла, войдите снова/.test(text) && (url.pathname !== "/auth" || url.searchParams.get("returnTo")?.includes(path));
  const want = name.includes("refresh живой") ? loaded : expired;
  const ok = !bad && want && errors.length === 0;
  const where = loaded ? "данные обновились, страница работает" : expired ? `«Сессия истекла» → ${url.pathname}${url.search}` : `${url.pathname}: ${text.slice(0, 160).replace(/\n/g, " | ")}`;
  results.push({ name, path, width, ok });
  console.log(`${ok ? "✓" : "✗"} ${name} · ${path} · ${width} · ${where}${bad ? ` · английский текст: «${bad}»` : ""}${errors.length ? " · ошибки JS: " + errors.join("; ") : ""}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[ ,:]+/g, "-")}${path.replace(/\//g, "-")}-${width}.png` });
  await ctx.close();
}
// После «Сессия истекла» вход возвращает на ту же страницу. Пустой профиль по правилу ведёт на заполнение профиля,
// поэтому на время проверки ставим имя и потом возвращаем пустое (аккаунт в исходном состоянии).
{
  const me = await fresh();
  const profile = (body) => fetch(`${SUPA}/rest/v1/profiles?id=eq.${me.user.id}`, { method: "PATCH",
    headers: { apikey: KEY, Authorization: `Bearer ${me.access_token}`, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(body) });
  const before = await fetch(`${SUPA}/rest/v1/profiles?id=eq.${me.user.id}&select=display_name`, { headers: { apikey: KEY, Authorization: `Bearer ${me.access_token}` } }).then((r) => r.json());
  if (!before[0]?.display_name) await profile({ display_name: "Проверка входа" });
  try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/auth?returnTo=%2Fmessages&expired=true`);
  await page.fill('input[name="email"]', "brutusag5545@gmail.com");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('form button[type="submit"]');
  await page.waitForURL((u) => u.pathname !== "/auth", { timeout: 20000 }).catch(() => {});
  const ok = new URL(page.url()).pathname === "/messages";
  results.push({ name: "возврат после входа", ok });
  console.log(`${ok ? "✓" : "✗"} вход со страницы «Сессия истекла» вернул на ${new URL(page.url()).pathname}`);
  await ctx.close();
  } finally {
    if (!before[0]?.display_name) await profile({ display_name: before[0]?.display_name ?? null });
  }
}
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `Не прошло: ${failed} из ${results.length}` : `Всё прошло: ${results.length}`);
process.exit(failed ? 1 : 0);
