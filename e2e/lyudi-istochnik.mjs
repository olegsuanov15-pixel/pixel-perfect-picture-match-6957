// «Известные люди» из одного источника (решение владельца 17.12.2026, правила п. 7): на странице фамилии в блоке
// только опубликованные люди из book_facts (kind person, функция public_book_facts), каждый своей строкой, и никого больше.
// Снятый в book_facts человек сразу пропадает со страницы; таблица notable_people сайтом не читается.
// Фамилии: те, где люди снимались 17.12 (Алиевы, Базаевы, Бугаевы, Кулаевы, Айдаровы, Кантемировы), и 8 случайных с людьми.
// node e2e/lyudi-istochnik.mjs http://localhost:4419 [папка для скриншотов]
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

// Тот же ключ имени, что в src/lib/notable.ts: имя и фамилия без отчества и без порядка слов.
const personKey = (name) => [...new Set(name.toLowerCase().replace(/ё/g, "е").replace(/\([^)]*\)/g, " ").split(/[\s.]+/)
  .filter((w) => w.length > 1 && !/(вич|вна|ична|чна)$/.test(w)).map((w) => w.replace(/(ов|ев|ин)а$/, "$1")))].sort().join("|");

const rest = async (path) => (await fetch(`${api}/rest/v1/${path}`, { headers: H })).json();
const facts = async (ids) => (await fetch(`${api}/rest/v1/rpc/public_book_facts`, { method: "POST", headers: H, body: JSON.stringify({ _family_ids: ids }) })).json();

// Таблица notable_people не должна отдавать на сайт ни одной записи.
const np = await rest("notable_people?select=id&status=eq.published&limit=1");
ok(Array.isArray(np) && np.length === 0, "notable_people: опубликованных записей нет, источник один (book_facts)");
const src = fs.readFileSync("src/lib/catalog.functions.ts", "utf8");
ok(!src.includes("notable_people"), "код страницы фамилии не читает notable_people");

const fixed = ["Алиевы", "Базаевы", "Бугаевы", "Кулаевы", "Айдаровы", "Кантемировы"];
const fams = await rest(`families?select=id,name,slug&name=in.(${fixed.join(",")})`);
const all = await rest("families?select=id,name,slug&is_stub=eq.false&limit=2000");
const withPeople = new Set((await facts(all.map((f) => f.id).slice(0, 300))).filter((f) => f.kind === "person").map((f) => f.family_id));
const pool = all.filter((f) => withPeople.has(f.id) && !fixed.includes(f.name)).sort(() => Math.random() - 0.5).slice(0, 8);
const list = [...fams, ...pool];

const b = await chromium.launch();
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const p = await b.newPage({ viewport: { width, height } });
  const js = []; p.on("pageerror", (e) => js.push(e.message.slice(0, 120)));
  for (const fam of list) {
    const want = new Map();
    for (const f of await facts([fam.id])) if (f.kind === "person" && f.family_id === fam.id && f.person) want.set(personKey(f.person), f.person);
    await p.goto(`${base}/surname/${fam.slug}`, { waitUntil: "networkidle", timeout: 60000 });
    await p.waitForSelector("h1", { timeout: 30000 });
    const more = p.locator(".notable-more");
    if (await more.count()) { await more.click(); await p.waitForTimeout(200); }
    const shown = await p.locator(".notable-row strong").evaluateAll((els) => els.map((e) => (e.firstChild?.textContent ?? "").trim()));
    const keys = shown.map(personKey);
    const extra = shown.filter((_, i) => !want.has(keys[i]));
    ok(extra.length === 0, `${width}, ${fam.name}: на странице только опубликованные люди из book_facts${extra.length ? ` (лишние: ${extra.join(", ")})` : ""}`);
    ok(new Set(keys).size === want.size, `${width}, ${fam.name}: людей на странице ${new Set(keys).size}, опубликовано ${want.size}`);
    const brackets = await p.locator(".notable-people").evaluateAll((els) => els.some((e) => /\[[^\]]*\]|—/.test(e.querySelector(".notable-list")?.textContent?.replace(/«[^»]*»/g, "") ?? "")));
    ok(!brackets, `${width}, ${fam.name}: в строках нет заглушек и длинного тире`);
    if (shots && want.size) await p.locator(".notable-people").screenshot({ path: `${shots}/${width}-${fam.slug}.png` }).catch(() => {});
  }
  ok(js.length === 0, `${width}: ошибок JavaScript нет${js.length ? `: ${js.join(" | ")}` : ""}`);
  await p.close();
}
await b.close();
console.log(errors.length ? `\nНЕ ПРОШЛО: ${errors.length}` : "\nВсё прошло");
process.exit(errors.length ? 1 : 0);
