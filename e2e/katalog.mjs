// Каталог фамилий (задание владельца 28.12.2026; правила п. 7).
// «Пока нет данных» только у фамилии без единого села (родовые сёла, сёла таблиц и переписей) и без опубликованных
// фактов из книг. Ожидание считается по базе тем же путём, что у сайта (public_catalog_summary, family_details,
// скрытые сёла src/data/sela-skryty.json), и сверяется построчно: каждая строка каталога с «нет данных» пуста
// по базе, каждая пустая по базе показывает «нет данных», число совпадает. У пяти фамилий с сёлами только
// из переписей видны сами сёла. Без заглушек и длинного тире; ошибок JavaScript нет; 1440 и 390.
// node e2e/katalog.mjs http://localhost:ПОРТ [папка для скриншотов]
import { chromium } from "playwright";
import fs from "fs";

const base = (process.argv[2] ?? "http://localhost:4419").replace(/\/$/, "");
const shots = process.argv[3];
if (shots) fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(".env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const api = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const errors = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) errors.push(msg); };
const NO_DATA = "Пока нет данных. Дополните историю";
const HEADINGS = new Set(["Тагаурских Алдаров", "Генерала Туганова"]);

async function all(path, post) {
  const rows = [];
  for (let a = 0; ; a += 1000) {
    // Страницы через limit/offset: у вызова функции (POST) заголовок Range не действует.
    const r = await fetch(`${api}/rest/v1/${path}&limit=1000&offset=${a}`, { method: post ? "POST" : "GET", headers: H, ...(post ? { body: "{}" } : {}) });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    const part = await r.json();
    rows.push(...part);
    if (part.length < 1000) break;
  }
  return rows;
}
const fams = await all("families?select=id,name,slug&order=id");
const details = new Map((await all("family_details?select=family_id,home_villages&order=family_id")).map((d) => [d.family_id, d.home_villages ?? []]));
const summary = new Map((await all("rpc/public_catalog_summary?order=family_id", true)).map((s) => [s.family_id, s]));
const hidden = JSON.parse(fs.readFileSync("src/data/sela-skryty.json", "utf8"));
const emptyByDb = (id) => {
  const home = (details.get(id) ?? []).filter((v) => !(hidden[id] ?? []).includes(v));
  const s = summary.get(id);
  const villages = (s?.villages ?? []).filter((v) => !HEADINGS.has(v.name));
  return !home.length && !villages.length && !(s?.fact_count > 0) && !(s?.list_count > 0);
};
const slugToId = new Map(fams.map((f) => [f.slug, f.id]));
const dbEmptyAll = fams.filter((f) => emptyByDb(f.id)).length;
console.log(`по базе: фамилий ${fams.length}, без сёл и фактов ${dbEmptyAll}`);
// Фамилии с сёлами только из переписей (нет родовых сёл и фактов) — в строке должны быть сёла.
const censusOnly = fams.filter((f) => !(details.get(f.id) ?? []).length && (summary.get(f.id)?.villages ?? []).some((v) => !HEADINGS.has(v.name))).slice(0, 5);

const browser = await chromium.launch();
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const js = [];
  page.on("pageerror", (e) => js.push(e.message));
  await page.goto(`${base}/catalog`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".app-list-row", { timeout: 60000 });
  const rows = await page.$$eval(".app-list-row", (els) => els.map((a) => ({ href: a.getAttribute("href") ?? "", line: a.querySelector("small")?.textContent ?? "" })));
  const shown = rows.map((r) => ({ ...r, id: slugToId.get(decodeURIComponent(r.href.replace(/^\/surname\//, "").split("?")[0])) }));
  ok(shown.every((r) => r.id), `${w}: каждая строка каталога найдена в базе (${shown.length})`);
  const pageEmpty = shown.filter((r) => r.line === NO_DATA);
  const expected = shown.filter((r) => r.id && emptyByDb(r.id));
  const wrongEmpty = pageEmpty.filter((r) => !emptyByDb(r.id));
  const missed = expected.filter((r) => r.line !== NO_DATA);
  ok(!wrongEmpty.length, `${w}: «нет данных» только у пустых по базе${wrongEmpty.length ? ": " + wrongEmpty.slice(0, 5).map((r) => r.href).join(", ") : ""}`);
  ok(!missed.length, `${w}: у всех пустых по базе «нет данных»${missed.length ? ": " + missed.slice(0, 5).map((r) => r.href).join(", ") : ""}`);
  ok(pageEmpty.length === expected.length, `${w}: «нет данных» на странице ${pageEmpty.length}, по базе ${expected.length}`);
  ok(shown.every((r) => !/—|\[[^\]]*\]/.test(r.line)), `${w}: в строках нет длинного тире и заглушек`);
  for (const f of censusOnly) {
    const r = shown.find((x) => x.id === f.id);
    const first = summary.get(f.id).villages.find((v) => !HEADINGS.has(v.name)).name;
    ok(r && r.line.includes(first), `${w}: ${f.name}: в строке село из переписи «${first}» · ${r?.line}`);
  }
  if (shots) {
    await page.screenshot({ path: `${shots}/katalog-${w}.png` });
    const fact = shown.find((r) => !/·/.test(r.line) && r.line !== NO_DATA);
    if (fact) { await page.locator(`.app-list-row[href="${fact.href}"]`).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${shots}/katalog-fakt-${w}.png` }); }
  }
  ok(!js.length, `${w}: ошибок JavaScript нет${js.length ? ": " + js[0] : ""}`);
  await page.close();
}
await browser.close();
console.log(errors.length ? `\nНЕ ПРОШЛО: ${errors.length}` : "\nВсё прошло");
process.exit(errors.length ? 1 : 0);
