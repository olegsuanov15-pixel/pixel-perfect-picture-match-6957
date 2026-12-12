// Вкладка со входом, открытая дольше срока токена (час), отчёт docs/otchet-2026-12-12-vhod.md.
// IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" node e2e/staraya-sessiya.mjs САЙТ [МИНУТ=62] [ПАПКА]
// Две вкладки: часы точные и часы на 4 минуты позади (как на телефоне со сбитым временем).
// Через МИНУТ: переход «Сообщения» → «Мой род» внутри вкладки; ждём рабочую страницу или «Сессия истекла»,
// без английского текста и без «Не удалось загрузить данные».
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
const BASE = (process.argv[2] ?? "https://www.ossetia.live").replace(/\/$/, "");
const MINUTES = Number(process.argv[3] ?? 62);
const SHOTS = process.argv[4]; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? ""; delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) { console.error("Нет пароля"); process.exit(2); }
const env = Object.fromEntries(readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n").filter((l) => l.includes("="))
  .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }));
const SUPA = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY, SK = `sb-${env.VITE_SUPABASE_PROJECT_ID}-auth-token`;
const clean = (v) => String(v).split(PASSWORD).join("***");
const ENGLISH = /Unauthorized|Invalid token|Bearer|JWT|Error:/i;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), clean(a.join(" ")));
const browser = await chromium.launch();
async function tab(label, skewMin) {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "brutusag5545@gmail.com", password: PASSWORD }) });
  const s = await r.json();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([k, v]) => { if (!sessionStorage.getItem("__seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("__seeded", "1"); } }, [SK, JSON.stringify(s)]);
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(clean(e.message)));
  if (skewMin) { await page.clock.install({ time: Date.now() - skewMin * 60000 }); await page.clock.resume(); }
  await page.goto(`${BASE}/profile`); await page.waitForTimeout(6000);
  log(label, "открыта:", new URL(page.url()).pathname);
  return { label, page, errors };
}
const tabs = [await tab("часы точные", 0), await tab("часы отстают на 4 мин", 4)];
await new Promise((r) => setTimeout(r, MINUTES * 60000));
let failed = 0;
for (const { label, page, errors } of tabs) {
  const token = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null")?.access_token, SK);
  const user = token ? await fetch(`${SUPA}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } }).then((r) => r.status) : "нет токена";
  const exp = token ? JSON.parse(Buffer.from(token.split(".")[1], "base64url")).exp : 0;
  log(label, `токен в браузере: истёк ${Math.round(Date.now() / 1000 - exp)} с назад по настоящим часам; сервис входа /user: ${user}`);
  for (const path of ["/messages", "/profile"]) {
    await page.evaluate((p) => { const a = [...document.querySelectorAll("a")].find((x) => new URL(x.href).pathname === p); if (a) a.click(); else window.location.assign(p); }, path);
    await page.waitForTimeout(7000);
  }
  const text = clean(await page.locator("body").innerText()); const url = new URL(page.url());
  const bad = text.match(ENGLISH)?.[0];
  const loaded = url.pathname === "/profile" && !/Не удалось загрузить данные|Сессия истекла/.test(text);
  const expired = /Сессия истекла, войдите снова/.test(text);
  const ok = !bad && (loaded || expired) && !/Не удалось загрузить данные/.test(text) && errors.length === 0;
  if (!ok) failed++;
  log(`${ok ? "✓" : "✗"} ${label}: ${loaded ? "«Мой род» открылся" : expired ? "«Сессия истекла» → " + url.pathname + url.search : url.pathname + ": " + text.slice(0, 200).replace(/\n/g, " | ")}${bad ? " · английский: «" + bad + "»" : ""}${errors.length ? " · ошибки JS: " + errors.join("; ") : ""}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/staraya-${label.replace(/ /g, "-")}-390.png` });
}
await browser.close();
console.log(failed ? `Не прошло: ${failed}` : "Всё прошло");
process.exit(failed ? 1 : 0);
