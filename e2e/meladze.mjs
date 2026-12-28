// Написание у нескольких фамилий (решение владельца 28.12.2026): «Меладзе» есть у Дряевых и Мелаевых.
// Выбор показывается в профиле (вход тестовым аккаунтом), в форме отметки и на адресе /surname/Меладзе.
// Страница фамилии Дряевых и каталог при этом без выбора. Профиль не сохраняется: аккаунт не меняется.
//
// Запуск: IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" \
//   node e2e/meladze.mjs http://localhost:ПОРТ

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

const BASE = (process.argv[2] ?? "https://www.ossetia.live").replace(/\/$/, "");
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: запускайте с IRONKARTA_TEST_PASSWORD из Связки ключей.");
  process.exit(2);
}
const SHOTS = `${homedir()}/Desktop/ironkarta-napisaniya`;
mkdirSync(SHOTS, { recursive: true });
const clean = (v) => String(v).split(PASSWORD).join("***");
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(clean(`${ok ? "✓" : "✗"} ${name}${detail ? ` · ${detail}` : ""}`));
};

const browser = await chromium.launch();
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // 1. Адрес с написанием: страница выбора.
    await page.goto(`${BASE}/surname/${encodeURIComponent("Меладзе")}`);
    const choice = page.getByText("Какую фамилию открыть?");
    await choice.waitFor({ timeout: 30000 });
    const links = await page.locator("main a[href^='/surname/']").allTextContents();
    check(`${width}: /surname/Меладзе — выбор`, links.includes("Дряевы") && links.includes("Мелаевы"), links.join(", "));
    await page.screenshot({ path: `${SHOTS}/adres-${width}.png` });
    await page.getByRole("link", { name: "Мелаевы" }).click();
    await page.waitForURL(/\/surname\/melaevy/, { timeout: 30000, waitUntil: "commit" });
    check(`${width}: переход к Мелаевым`, true, new URL(page.url()).pathname);

    // 2. Страница фамилии Дряевых: без выбора.
    await page.goto(`${BASE}/surname/dryaevy`);
    await page.locator("h1").first().waitFor({ timeout: 30000 });
    check(`${width}: страница Дряевых без выбора`, !(await page.getByText("Какую фамилию открыть?").count()));

    // 3. Вход тестовым аккаунтом.
    await page.goto(`${BASE}/profile`);
    await page.waitForURL((u) => u.pathname === "/auth", { timeout: 40000, waitUntil: "commit" });
    await page.fill('input[name="email"]', EMAIL);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('form button[type="submit"]');
    await page.waitForURL((u) => u.pathname !== "/auth", { timeout: 40000, waitUntil: "commit" });
    if (!new URL(page.url()).pathname.startsWith("/profile")) await page.goto(`${BASE}/profile`);
    // 4. Форма отметки (со входом, как в e2e/mesta.mjs).
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    const open = page.locator(".sheet-add").first();
    await open.waitFor({ timeout: 40000 });
    const form = page.locator("#add-point form");
    for (let i = 0; i < 15 && !(await form.isVisible()); i++) {
      await open.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(2000);
    }
    await form.waitFor({ timeout: 40000 });
    await form.locator('input[name="surname"]').fill("Меладзе");
    const box = form.locator(".surname-choice");
    await box.waitFor({ timeout: 10000 });
    const btns = await box.locator("button").allTextContents();
    check(`${width}: отметка — выбор фамилии`, btns.includes("Дряевы") && btns.includes("Мелаевы"), btns.join(", "));
    await box.locator(".surname-choice-source").first().waitFor({ timeout: 10000 }).catch(() => {});
    check(`${width}: у вариантов видны источники`, (await box.locator(".surname-choice-source").count()) >= 1);
    const invalid = await form.locator('input[name="surname"]').evaluate((el) => !el.checkValidity());
    check(`${width}: без выбора форма не отправляется`, invalid);
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/otmetka-${width}.png` });
    await box.getByRole("button", { name: "Мелаевы" }).click();
    const value = await form.locator('input[name="surname"]').inputValue();
    check(`${width}: выбор ставит фамилию`, value === "Мелаевы" && !(await form.locator(".surname-choice").count()), value);

    // 5. Профиль: выбор, без сохранения.
    await page.goto(`${BASE}/profile`);
    const edit = page.getByRole("button", { name: "Редактировать профиль" }).first();
    await edit.waitFor({ timeout: 30000 }).catch(() => {});
    if (await edit.count()) await edit.click();
    const family = page.locator('input[name="family"]');
    await family.waitFor({ timeout: 30000 });
    const before = await family.inputValue();
    await family.fill("Меладзе");
    const pbox = page.locator(".surname-choice");
    await pbox.waitFor({ timeout: 10000 });
    const pbtns = await pbox.locator("button").allTextContents();
    check(`${width}: профиль — выбор фамилии`, pbtns.includes("Дряевы") && pbtns.includes("Мелаевы"), pbtns.join(", "));
    await pbox.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/profil-${width}.png` });
    await family.fill(before);
    check(`${width}: профиль не сохранялся`, true, `в поле снова «${before}»`);
    check(`${width}: нет ошибок JavaScript`, errors.length === 0, errors.join(" | "));
    await context.close();
  }
} catch (e) {
  failed++;
  console.log(clean(`✗ сбой: ${e.message}`));
} finally {
  await browser.close();
}
console.log(failed ? `Не прошло: ${failed}` : "Всё прошло");
process.exit(failed ? 1 : 0);
