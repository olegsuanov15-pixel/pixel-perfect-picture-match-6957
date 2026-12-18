// Блок «В списках фамилий» (задание владельца 18.12.2026, задача 2, часть А; правила п. 7).
// Данные: все опубликованные факты вида list (public_book_facts, как их получает сайт). У каждого: цитата начинается
// с заголовка списка, в ней есть строка с самой фамилией, есть печатная страница; в пересказе нет длинного тире,
// заглушек и битых символов; каждая форма из пересказа есть в цитате. Страницы: 6 фамилий на 1440 и 390,
// блок виден, в нём цитата этой фамилии, ошибок JavaScript нет.
// node e2e/spiski.mjs http://localhost:4419 [папка для скриншотов]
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
const facts = async (ids) => (await fetch(`${api}/rest/v1/rpc/public_book_facts`, { method: "POST", headers: H, body: JSON.stringify({ _family_ids: ids }) })).json();

const fams = [];
for (let a = 0; ; a += 1000) {
  const part = await (await fetch(`${api}/rest/v1/families?select=id,name,slug&order=name`, { headers: { ...H, Range: `${a}-${a + 999}` } })).json();
  fams.push(...part);
  if (part.length < 1000) break;
}
const rows = [];
for (let i = 0; i < fams.length; i += 200) rows.push(...(await facts(fams.slice(i, i + 200).map((f) => f.id))).filter((f) => f.kind === "list"));
ok(rows.length >= 800, `опубликованных фактов «в списках фамилий»: ${rows.length}`);
const HEADS = ["ОСЕТИНСКИЕ ФАМИЛИИ", "Здесь приводится их список", "Ниже публикуются дополнительные сведения", "ЦАХИЛТА", "По народному преданию, общим предком дигорцев"];
const key5 = (w) => w.toLowerCase().replace(/ё/g, "е").slice(0, Math.max(4, w.length - 2));
const bad = [];
for (const f of rows) {
  const q = f.quote.replace(/\s+/g, " ");
  const why = [];
  if (!HEADS.some((h) => q.startsWith(h))) why.push("нет заголовка списка");
  if (!q.toLowerCase().replace(/ё/g, "е").includes(key5(f.family_name))) why.push("нет строки фамилии");
  if (!f.printed_page) why.push("нет страницы");
  if (/—|\[[^\]]*\]|[�\u0000-\u001F]/.test(f.summary)) why.push("тире, заглушка или битый символ в пересказе");
  const forms = [...f.summary.matchAll(/(?:форма|Грузинская): ([^.]+)\./g)].flatMap((m) => m[1].split(", "));
  const lost = forms.filter((w) => !q.includes(w));
  if (lost.length) why.push(`форм нет в цитате: ${lost.join(", ")}`);
  if (why.length) bad.push(`${f.family_name}: ${why.join("; ")}`);
}
ok(bad.length === 0, `у всех ${rows.length}: заголовок списка, строка фамилии, страница, формы из цитаты${bad.length ? `, не прошли ${bad.length}:\n  ${bad.slice(0, 30).join("\n  ")}` : ""}`);

const names = ["Абациевы", "Кокуаевы", "Гизиновы", "Кусаевы", "Тохсиевы", "Хесоновы"];
const pick = fams.filter((f) => names.includes(f.name));
const b = await chromium.launch();
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const p = await b.newPage({ viewport: { width, height } });
  const js = []; p.on("pageerror", (e) => js.push(e.message.slice(0, 120)));
  for (const fam of pick) {
    await p.goto(`${base}/surname/${fam.slug}`, { waitUntil: "networkidle", timeout: 60000 });
    await p.waitForSelector("h1", { timeout: 30000 });
    const sec = p.locator("section.book-facts-section", { has: p.locator("h2", { hasText: "В списках фамилий" }) });
    const text = (await sec.count()) ? await sec.first().innerText() : "";
    const mine = rows.filter((f) => f.family_id === fam.id);
    const seen = mine.length > 0 && mine.every((f) => text.replace(/\s+/g, " ").includes(f.quote.split(" … ").pop().replace(/\s+/g, " ").slice(0, 12)));
    ok(seen, `${width}, ${fam.name}: блок «В списках фамилий» со строкой из книги`);
    if (shots && (await sec.count())) await sec.first().screenshot({ path: `${shots}/${width}-${fam.slug}.png` }).catch(() => {});
  }
  ok(js.length === 0, `${width}: ошибок JavaScript нет${js.length ? `: ${js.join("; ")}` : ""}`);
  await p.close();
}
await b.close();
console.log(errors.length ? `\nНЕ ПРОШЛО: ${errors.length}` : "\nВСЁ ПРОШЛО");
process.exit(errors.length ? 1 : 0);
