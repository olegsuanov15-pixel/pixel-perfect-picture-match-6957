// Подпись «Известного человека» не шире цитаты (решение владельца 18.12.2026, правила п. 4 и п. 7).
// Данные: все опубликованные люди из book_facts (public_book_facts, как их получает сайт). У каждого имя, годы и строка
// проверяются правилом src/lib/podpis.ts: каждое звание, степень, год и награда подписи должны найтись в цитате.
// Плюс: в подписи нет битых символов, длинного тире и заглушек. Страницы: фамилии из примеров владельца на 1440 и 390,
// строка человека на сайте совпадает со строкой или цитатой одной из его записей.
// node e2e/lyudi-podpis.mjs http://localhost:4419 [папка для скриншотов]
import { chromium } from "playwright";
import fs from "fs";
import { podpisCheloveka } from "../src/lib/podpis.ts";

const base = (process.argv[2] ?? "http://localhost:4419").replace(/\/$/, "");
const shots = process.argv[3];
if (shots) fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(".env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const api = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const errors = [];
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) errors.push(msg); };
const rest = async (path) => (await fetch(`${api}/rest/v1/${path}`, { headers: H })).json();
const facts = async (ids) => (await fetch(`${api}/rest/v1/rpc/public_book_facts`, { method: "POST", headers: H, body: JSON.stringify({ _family_ids: ids }) })).json();

// 1. Данные: все люди всех фамилий.
const fams = [];
for (let a = 0; ; a += 1000) {
  const part = await (await fetch(`${api}/rest/v1/families?select=id,name,slug&order=name`, { headers: { ...H, Range: `${a}-${a + 999}` } })).json();
  fams.push(...part);
  if (part.length < 1000) break;
}
const people = [];
for (let i = 0; i < fams.length; i += 200) people.push(...(await facts(fams.slice(i, i + 200).map((f) => f.id))).filter((f) => f.kind === "person"));
ok(people.length > 0, `опубликованных людей в book_facts: ${people.length}`);
const wide = [];
for (const f of people) {
  const extra = podpisCheloveka(f);
  if (extra.length) wide.push(`${f.family_name}: ${f.person} (нет в цитате: ${extra.join(", ")})`);
}
ok(wide.length === 0, `подпись не шире цитаты у всех ${people.length}${wide.length ? `, не прошли ${wide.length}:\n  ${wide.slice(0, 40).join("\n  ")}` : ""}`);
const broken = people.filter((f) => /[�\u0000-\u001F]/.test(`${f.person}${f.years ?? ""}${f.summary}`) || /—|\[[^\]]*\]/.test(`${f.person}${f.years ?? ""}${f.summary}`));
ok(broken.length === 0, `в подписях нет битых символов, длинного тире и заглушек${broken.length ? `: ${broken.map((f) => `${f.family_name}: ${f.person}`).join("; ")}` : ""}`);

// 2. Страницы: примеры владельца (Богиевы, Кабалоевы, Татоновы) и ещё три фамилии с людьми из таблиц.
const flat = (s) => s.replace(/\s+/g, " ").replace(/[«»"]/g, "").trim();
const names = ["Богиевы", "Кабалоевы", "Татоновы", "Кантемировы", "Хаевы", "Газзаевы"];
const list = await rest(`families?select=id,name,slug&name=in.(${names.join(",")})`);
const b = await chromium.launch();
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const p = await b.newPage({ viewport: { width, height } });
  const js = []; p.on("pageerror", (e) => js.push(e.message.slice(0, 120)));
  for (const fam of list) {
    const mine = people.filter((f) => f.family_id === fam.id);
    const allowed = new Set(mine.flatMap((f) => [flat(f.summary), flat(f.quote.replace(/(\w)-\s+(\w)/g, "$1$2"))]));
    await p.goto(`${base}/surname/${fam.slug}`, { waitUntil: "networkidle", timeout: 60000 });
    await p.waitForSelector("h1", { timeout: 30000 });
    const more = p.locator(".notable-more");
    if (await more.count()) { await more.click(); await p.waitForTimeout(200); }
    const rows = await p.locator(".notable-row").evaluateAll((els) => els.map((e) => ({ name: (e.querySelector("strong")?.firstChild?.textContent ?? "").trim(), about: e.querySelector(".notable-about")?.textContent ?? "" })));
    const stray = rows.filter((r) => r.about && ![...allowed].some((a) => flat(r.about).includes(a) || a.includes(flat(r.about))));
    ok(rows.length > 0 && stray.length === 0, `${width}, ${fam.name}: строк ${rows.length}, у каждой строка из записи этого человека${stray.length ? ` (чужие: ${stray.map((r) => r.name).join(", ")})` : ""}`);
    if (shots) await p.locator(".notable-people").screenshot({ path: `${shots}/${width}-${fam.slug}.png` }).catch(() => {});
  }
  ok(js.length === 0, `${width}: ошибок JavaScript нет${js.length ? `: ${js.join(" | ")}` : ""}`);
  await p.close();
}
await b.close();
console.log(errors.length ? `\nНЕ ПРОШЛО: ${errors.length}` : "\nВсё прошло");
process.exit(errors.length ? 1 : 0);
