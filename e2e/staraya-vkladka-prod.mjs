// Старая вкладка на живом сайте (docs/pravila-ironkarta.md, п. 7).
//   node e2e/staraya-vkladka-prod.mjs ПАПКА_СКРИНШОТОВ ФАЙЛ_ГОТОВНОСТИ [https://ossetia.live]
// Запускать в фоне ДО push в vercel-migration: открывает сайт на 1440 и 390 и ждёт, пока появится
// ФАЙЛ_ГОТОВНОСТИ (touch после «success» у Vercel). Потом ждёт новую сборку на проде (сменился главный файл),
// в той же вкладке кликает «Каталог» и «Назад». Ожидается: страница один раз сама перезагрузилась,
// каталог открылся, «Назад» вернул карту, ошибок JavaScript нет.
import { chromium } from "playwright";
import { existsSync } from "node:fs";
const [dir, ready, base = "https://ossetia.live"] = process.argv.slice(2);
const mainAsset = async () => ((await (await fetch(base + "/?v=" + Date.now())).text()).match(/\/assets\/index-[\w-]+\.js/) ?? [""])[0];
const b = await chromium.launch();
const tabs = [];
for (const w of [1440, 390]) {
  const page = await (await b.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 } })).newPage();
  const st = { w, page, errors: [], notFound: [], loads: 0 };
  page.on("pageerror", (e) => st.errors.push(e.message));
  page.on("response", (r) => { if (r.status() === 404 && r.url().includes("/assets/")) st.notFound.push(r.url().split("/").pop()); });
  page.on("load", () => { st.loads += 1; });
  await page.goto(base + "/", { waitUntil: "networkidle" });
  tabs.push(st);
  console.log(w, "старая вкладка открыта");
}
const before = await mainAsset();
while (!existsSync(ready)) await new Promise((r) => setTimeout(r, 3000));
const t0 = Date.now();
while ((await mainAsset()) === before && Date.now() - t0 < 300000) await new Promise((r) => setTimeout(r, 5000));
console.log("новая версия на проде через", Math.round((Date.now() - t0) / 1000), "с", before === (await mainAsset()) ? "(главный файл не сменился)" : "");
let ok = true;
for (const st of tabs) {
  const loads0 = st.loads;
  await st.page.getByRole("link", { name: /Каталог/ }).first().click();
  await st.page.waitForTimeout(6000);
  const catalog = /Каталог фамилий/.test(await st.page.locator("main").innerText().catch(() => ""));
  await st.page.goBack(); await st.page.waitForTimeout(8000);
  const map = await st.page.locator("canvas.maplibregl-canvas").count();
  const res = { каталог: catalog, перезагрузок: st.loads - loads0, "404": st.notFound, карта: map > 0, ошибки_js: st.errors };
  console.log(st.w, JSON.stringify(res));
  await st.page.screenshot({ path: `${dir}/staraya-vkladka-prod-${st.w}.png` });
  if (!catalog || !map || st.errors.length || st.loads - loads0 > 2) ok = false;
}
await b.close();
console.log(ok ? "Всё прошло" : "Не прошло");
process.exit(ok ? 0 : 1);
