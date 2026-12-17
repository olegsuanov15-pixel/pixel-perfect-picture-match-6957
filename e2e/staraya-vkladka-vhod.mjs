// Старая вкладка и вход после выкладки (docs/pravila-ironkarta.md, п. 7).
//
//   IRONKARTA_TEST_PASSWORD="$(security find-generic-password -s ironkarta-test -a test-login -w)" node e2e/staraya-vkladka-vhod.mjs
//
// Как e2e/staraya-vkladka.mjs: две сборки, «старая» A и «новая» B (в B временно изменены
// страницы входа, «Моего рода», «Сообщений» и каталога, чтобы у их файлов сменились имена;
// файлы сразу возвращаются). Сервер с A, потом на том же порту B («выкладка»).
// Настоящий тестовый аккаунт, пароль только из переменной окружения, нигде не печатается.
// Проверки на 1440 и 390:
//   1. Гость открыл карту до выкладки, после выкладки нажал «Мой род» и вошёл:
//      вход открылся, после входа «Мой род», «Карта» с точками, «Каталог», «Сообщения».
//   2. Форма входа открыта до выкладки, пароль отправлен после выкладки:
//      вход прошёл, страница после входа рабочая.
//   3. Вкладка со входом открыта до выкладки: после выкладки «Каталог» и «Мой род» открываются,
//      вход не потерялся.
// Везде: нет «Не удалось загрузить данные», нет ошибок JavaScript (кроме сообщений о старом
// файле, после которых страница сама перезагружается).

import { chromium } from "playwright";
import { execSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const PORT = 5311;
const BASE = `http://localhost:${PORT}`;
const EMAIL = "brutusag5545@gmail.com";
const PASSWORD = process.env.IRONKARTA_TEST_PASSWORD ?? "";
delete process.env.IRONKARTA_TEST_PASSWORD;
if (!PASSWORD) {
  console.error("Нет пароля: IRONKARTA_TEST_PASSWORD из Связки ключей");
  process.exit(2);
}
const clean = (value) => String(value).split(PASSWORD).join("***");
const WORK = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "staraya-vkladka-vhod-"));
const env = Object.fromEntries(
  readFileSync(join(ROOT, ".env"), "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^"|"$/g, "")];
    }),
);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(clean(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}`));
};

const CHANGED = [
  "src/routes/auth.tsx",
  "src/routes/catalog.tsx",
  "src/routes/_authenticated/profile.tsx",
  "src/routes/_authenticated/messages.tsx",
];

function build(target) {
  execSync("npx vite build", { cwd: ROOT, stdio: "ignore", env: { ...process.env, NITRO_PRESET: "node-server" } });
  cpSync(join(ROOT, ".output"), target, { recursive: true });
}

function buildBoth() {
  console.log("Сборка A (старая)…");
  build(join(WORK, "A"));
  const files = CHANGED.map((f) => join(ROOT, f));
  const originals = files.map((f) => readFileSync(f, "utf8"));
  try {
    files.forEach((f, i) => writeFileSync(f, `${originals[i]}\nconsole.debug("e2e: сборка B");\n`));
    console.log("Сборка B (новая)…");
    build(join(WORK, "B"));
  } finally {
    files.forEach((f, i) => writeFileSync(f, originals[i]));
  }
}

let server = null;
async function serve(name) {
  if (server) await new Promise((resolve) => (server.once("exit", resolve), server.kill()));
  server = spawn("node", [join(WORK, name, "server/index.mjs")], {
    env: { ...process.env, ...env, PORT: String(PORT), HOST: "127.0.0.1" },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`сервер ${name} не запустился`);
}

async function openPage(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } });
  await context.addInitScript(() => localStorage.setItem("ironkarta:intro-seen", "1"));
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  const watch = { errors: [], missing: [] };
  page.on("pageerror", (error) => watch.errors.push(clean(error.message).slice(0, 200)));
  page.on("response", (response) => {
    if (response.status() === 404 && response.url().includes("/assets/")) watch.missing.push(response.url().split("/").pop());
  });
  return { context, page, watch };
}

const realErrors = (watch) => watch.errors.filter((m) => !/dynamically imported module|preload|Importing a module script failed/i.test(m));
const link = (page, href) => page.locator(`a[href="${href}"]:visible`).first();
const dataError = async (page) => (await page.getByRole("heading", { name: "Не удалось загрузить данные" }).count()) > 0;
const path = (page) => new URL(page.url()).pathname;

async function fillLogin(page) {
  await page.locator('input[name="email"]').waitFor();
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
}
async function submitLogin(page) {
  await page.click('form button[type="submit"]');
  await page.waitForURL((u) => u.pathname !== "/auth", { timeout: 25000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

async function afterLogin(page, watch, tag) {
  // «Мой род»
  await link(page, "/profile").click();
  await page.waitForURL((u) => u.pathname === "/profile");
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(800);
  check(`${tag}: «Мой род» со входом`, path(page) === "/profile" && !(await dataError(page)), path(page));
  // «Карта» с точками
  await link(page, "/").click();
  await page.waitForURL((u) => u.pathname === "/");
  const pins = await page
    .waitForSelector(".ik-pin, .ik-cluster, .maplibregl-marker", { timeout: 20000 })
    .then(() => page.locator(".ik-pin, .ik-cluster, .maplibregl-marker").count(), () => 0);
  check(`${tag}: карта с точками`, pins > 0 && !(await dataError(page)), `точек ${pins}`);
  // «Каталог»
  await link(page, "/catalog").click();
  await page.waitForURL((u) => u.pathname === "/catalog");
  const rows = await page
    .waitForFunction(() => document.querySelectorAll(".app-list-row").length > 50, null, { timeout: 20000 })
    .then(() => page.locator(".app-list-row").count(), () => 0);
  check(`${tag}: каталог`, rows > 50, `строк ${rows}`);
  // «Сообщения»
  await page.goto(`${BASE}/messages`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  const text = await page.locator("main").innerText().catch(() => "");
  check(`${tag}: «Сообщения»`, path(page) === "/messages" && text.length > 20 && !(await dataError(page)), path(page));
  check(`${tag}: ошибок JavaScript нет`, realErrors(watch).length === 0, realErrors(watch).join(" | "));
}

async function run() {
  buildBoth();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    for (const width of [1440, 390]) {
      // 1. Гость открыл карту до выкладки, вошёл после.
      {
        await serve("A");
        const { context, page, watch } = await openPage(browser, width);
        await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
        await serve("B");
        await link(page, "/profile").click();
        await page.waitForURL((u) => u.pathname === "/auth", { timeout: 20000 });
        await fillLogin(page);
        check(`${width} гость → вход: форма входа открылась`, true, `старых файлов 404: ${watch.missing.length}`);
        await submitLogin(page);
        check(`${width} гость → вход: вошёл`, path(page) !== "/auth" && !(await dataError(page)), path(page));
        await afterLogin(page, watch, `${width} гость → вход`);
        await context.close();
      }
      // 2. Форма входа открыта до выкладки, пароль отправлен после.
      {
        await serve("A");
        const { context, page, watch } = await openPage(browser, width);
        await page.goto(`${BASE}/auth`, { waitUntil: "networkidle" });
        await fillLogin(page);
        await serve("B");
        await submitLogin(page);
        check(`${width} форма до выкладки: вошёл`, path(page) !== "/auth" && !(await dataError(page)), `${path(page)} · старых файлов 404: ${watch.missing.length}`);
        await afterLogin(page, watch, `${width} форма до выкладки`);
        await context.close();
      }
      // 3. Вкладка со входом открыта до выкладки.
      {
        await serve("A");
        const { context, page, watch } = await openPage(browser, width);
        await page.goto(`${BASE}/auth`, { waitUntil: "networkidle" });
        await fillLogin(page);
        await submitLogin(page);
        await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
        await serve("B");
        await link(page, "/catalog").click();
        await page.waitForURL((u) => u.pathname === "/catalog");
        await page.waitForFunction(() => document.querySelectorAll(".app-list-row").length > 50, null, { timeout: 20000 }).catch(() => {});
        check(`${width} со входом до выкладки: старый файл 404`, watch.missing.length > 0, watch.missing.join(", "));
        await afterLogin(page, watch, `${width} со входом до выкладки`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
}

try {
  await run();
} catch (error) {
  check("проверка дошла до конца", false, error.message.split("\n")[0]);
} finally {
  rmSync(WORK, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `Не прошло: ${failed} из ${results.length}` : `Всё прошло: ${results.length}`);
process.exit(failed ? 1 : 0);
