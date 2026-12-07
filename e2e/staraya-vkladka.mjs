// Старая вкладка и старый HTML после выкладки (docs/pravila-ironkarta.md, п. 7).
//
//   node e2e/staraya-vkladka.mjs
//
// Собирает сайт два раза: «старая» сборка A и «новая» сборка B (в B временно изменены
// src/routes/catalog.tsx и stories.tsx, чтобы у файлов сменились имена; файлы сразу
// возвращаются). Сервер со сборкой A, потом на том же порту B («выкладка»: файлов
// старой сборки больше нет, как на Vercel). Проверки на 1440 и 390:
//   1. Вкладка открыта до выкладки, клик «Каталог»: файл старой сборки 404, страница
//      один раз сама перезагружается и показывает каталог, ошибок JavaScript нет.
//   2. Вторая выкладка в ту же минуту, клик «История»: страница тоже открывается.
//   3. Старый HTML из кэша («Назад», восстановление вкладки) при новой сборке на сервере:
//      главный файл сайта 404. Ожидается одна перезагрузка и карта с точками.
// Сайт ходит в настоящую базу только на чтение (гость).

import { chromium } from "playwright";
import { execSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const PORT = 5310;
const BASE = `http://localhost:${PORT}`;
const WORK = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "staraya-vkladka-"));
const env = Object.fromEntries(
  readFileSync(join(ROOT, ".env"), "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [
        line.slice(0, i).trim(),
        line
          .slice(i + 1)
          .trim()
          .replace(/^"|"$/g, ""),
      ];
    }),
);

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}`);
};

function build(target) {
  execSync("npx vite build", {
    cwd: ROOT,
    stdio: "ignore",
    env: { ...process.env, NITRO_PRESET: "node-server" },
  });
  cpSync(join(ROOT, ".output"), target, { recursive: true });
}

function buildBoth() {
  console.log("Сборка A (старая)…");
  build(join(WORK, "A"));
  const files = ["src/routes/catalog.tsx", "src/routes/stories.tsx"].map((f) => join(ROOT, f));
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
  const context = await browser.newContext({
    viewport: { width, height: width > 500 ? 900 : 844 },
  });
  const page = await context.newPage();
  const watch = { errors: [], missing: [] };
  page.on("pageerror", (error) => watch.errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() === 404 && response.url().includes("/assets/"))
      watch.missing.push(response.url().split("/").pop());
  });
  return { context, page, watch };
}

const navLink = (page, width, name) =>
  width > 500
    ? page.locator("header").getByRole("link", { name })
    : page.getByRole("link", { name }).last();
const navigationType = (page) =>
  page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type);
const realErrors = (watch) =>
  watch.errors.filter((m) => !/dynamically imported module|preload/i.test(m));

async function run() {
  buildBoth();
  const browser = await chromium.launch();
  try {
    for (const width of [1440, 390]) {
      // 1. Вкладка открыта до выкладки.
      await serve("A");
      const { context, page, watch } = await openPage(browser, width);
      await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
      check(
        `${width}: старая сборка открылась`,
        (await page.locator(".maplibregl-canvas").count()) > 0,
      );
      await serve("B");
      await navLink(page, width, "Каталог").click();
      await page.waitForURL(/\/catalog/, { timeout: 15000 });
      await page.getByRole("heading", { level: 1, name: /Каталог/ }).waitFor({ timeout: 20000 });
      check(
        `${width}: старый файл не нашёлся (404)`,
        watch.missing.length > 0,
        watch.missing.join(", "),
      );
      check(`${width}: страница сама перезагрузилась`, (await navigationType(page)) === "reload");
      check(
        `${width}: после перезагрузки открыт каталог, ошибок JavaScript нет`,
        realErrors(watch).length === 0,
        realErrors(watch).join(" | "),
      );

      // 2. Вторая выкладка в ту же минуту (вкладка теперь на B, на сервере снова A).
      await serve("A");
      await navLink(page, width, "История").click();
      await page.waitForURL(/\/stories/, { timeout: 15000 });
      const opened = await page
        .getByRole("heading", { level: 1, name: /История/ })
        .waitFor({ timeout: 20000 })
        .then(
          () => true,
          () => false,
        );
      check(
        `${width}: вторая выкладка: «История» открылась`,
        opened && realErrors(watch).length === 0,
        realErrors(watch).join(" | "),
      );
      await context.close();

      // 3. Старый HTML из кэша, на сервере новая сборка.
      await serve("A");
      const oldHtml = await (await fetch(`${BASE}/`)).text();
      await serve("B");
      const cached = await openPage(browser, width);
      let servedOld = false;
      await cached.page.route(`${BASE}/`, (route) => {
        if (servedOld || route.request().resourceType() !== "document") return route.continue();
        servedOld = true;
        return route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: oldHtml,
        });
      });
      await cached.page.goto(`${BASE}/`);
      const markers = await cached.page
        .waitForFunction(
          () =>
            document.querySelectorAll(".maplibregl-canvas").length > 0 &&
            document.querySelectorAll(".maplibregl-marker").length > 0,
          null,
          { timeout: 25000 },
        )
        .then(
          () => true,
          () => false,
        );
      await cached.page.waitForLoadState("networkidle");
      check(
        `${width}: старый HTML: главный файл 404`,
        cached.watch.missing.some((f) => f.startsWith("index-")),
        cached.watch.missing.join(", "),
      );
      check(
        `${width}: старый HTML: страница сама перезагрузилась`,
        (await navigationType(cached.page)) === "reload",
      );
      check(`${width}: старый HTML: карта с точками`, markers);
      check(
        `${width}: старый HTML: ошибок JavaScript нет`,
        realErrors(cached.watch).length === 0,
        realErrors(cached.watch).join(" | "),
      );
      await cached.page.screenshot({ path: join(WORK, `stary-html-${width}.png`) });
      await cached.context.close();
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
}

try {
  await run();
} catch (error) {
  check("проверка дошла до конца", false, error.message);
}
rmSync(join(WORK, "A"), { recursive: true, force: true });
rmSync(join(WORK, "B"), { recursive: true, force: true });
console.log(`\nСкриншоты: ${WORK}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `Не прошло: ${failed} из ${results.length}` : `Всё прошло: ${results.length}`);
process.exit(failed ? 1 : 0);
