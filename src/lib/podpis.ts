/**
 * Подпись «Известного человека» не шире цитаты (решение владельца 18.12.2026, правила п. 4 и п. 7).
 * Каждое слово подписи (имя, годы, строка) должно найтись в цитате: по основе слова, число точно.
 * Звание, степень, год и награда, которых нет в цитате, проверку роняют.
 * Сокращения книги раскрываются: «н. а.» = народный артист, «засл.» = заслуженный, «д. м. н.» = доктор медицинских наук.
 * В имени засчитываются фамилия страницы и инициалы из цитаты («И. М. Дзусова» для «Ибрагим Магометович Дзусов»).
 * Используется в e2e/lyudi-podpis.mjs и src/test/podpis.test.ts.
 */

const L = "а-яёa-z0-9";
const before = `(?<![${L}])`;
const after = `(?![${L}])`;

const STOP = new Set(
  ("и в во на с со из за по к о об от до для а но его её ее их при как также был была было были г гг год года году годах лет р род " +
    "родился родилась он она не же то что это этот эта один одна одно него нем ней им ему свой свои своей своих").split(" "),
);

/** Сокращения из книг: [образец, раскрытие]. Границы слова заданы явно, \b в JS не знает кириллицу. */
const ABBR: [string, string][] = ([
  ["н\\.\\s*а\\.", "народный артист"],
  ["з\\.\\s*а\\.", "заслуженный артист"],
  ["з\\.\\s*д\\.\\s*и\\.", "заслуженный деятель искусств"],
  ["засл\\.", "заслуженный"],
  ["нар\\.", "народный"],
  ["налог\\.", "налоговой"],
  ["худ\\.", "художник"],
  ["арт\\.", "артист"],
  ["зас\\.", "заслуженный"],
  ["иск\\.", "искусств"],
  ["д\\.\\s*м\\.\\s*н\\.", "доктор медицинских наук"],
  ["д\\.\\s*и\\.\\s*н\\.", "доктор исторических наук"],
  ["д\\.\\s*т\\.\\s*н\\.", "доктор технических наук"],
  ["д\\.\\s*э\\.\\s*н\\.", "доктор экономических наук"],
  ["д\\.\\s*ф(?:ил|илол)?\\.\\s*н\\.", "доктор филологических наук"],
  ["д\\.\\s*филос\\.\\s*н\\.", "доктор философских наук"],
  ["д\\.\\s*х\\.\\s*н\\.", "доктор химических наук"],
  ["д\\.\\s*б\\.\\s*н\\.", "доктор биологических наук"],
  ["д\\.\\s*п\\.\\s*н\\.", "доктор педагогических наук"],
  ["д\\.\\s*с\\.?-?\\s*х\\.\\s*н\\.", "доктор сельскохозяйственных наук"],
  ["д\\.\\s*ю\\.\\s*н\\.", "доктор юридических наук"],
  ["д\\.\\s*ф\\.?-?\\s*м\\.\\s*н\\.", "доктор физико математических наук"],
  ["д\\.\\s*г\\.?\\s*-?\\s*м\\.\\s*н\\.", "доктор геолого минералогических наук"],
  ["к\\.\\s*м\\.\\s*н\\.", "кандидат медицинских наук"],
  ["мс", "мастер спорта"],
  ["змс", "заслуженный мастер спорта"],
  ["гсс", "герой советского союза"],
  ["сср", "ссср"],
  ["гсср", "грузинской ссср"],
] as [string, string][]).map(([a, b]): [string, string] => [`${before}${a}${a.endsWith(".") ? "" : after}`, b]);

function lower(s: string) {
  return (s ?? "").toLowerCase().replace(/ё/g, "е").replace(/‑/g, "-");
}
function expand(s: string) {
  for (const [a, b] of ABBR) s = s.replace(new RegExp(a, "g"), ` ${b} `);
  return s;
}
/** Слова со склеенными переносами и составными через дефис или тире («греко-римской», «РСО—Алания»). */
function words(s: string) {
  return expand(lower(s).replace(/([а-яa-z0-9])[-—–]\s*([а-яa-z0-9])/g, "$1$2")).match(/[а-яa-z]+/g) ?? [];
}
function nums(s: string) {
  return new Set((s ?? "").match(/\d{3,4}/g) ?? []);
}
function key(w: string) {
  return w.length > 5 ? w.slice(0, 5) : w.length >= 4 ? w.slice(0, -1) : w;
}

/** Что в подписи есть, а в цитате нет. Пустой список: подпись не шире цитаты. */
export function shireCitaty(caption: string, quote: string, person = "", family = ""): string[] {
  const qw = words(quote);
  const qs = new Set(qw.map(key));
  const qall = new Set([...qw, ...(lower(quote).match(/[а-яa-z]+/g) ?? [])]);
  const initials = new Set([...(quote ?? "").matchAll(/(?<![А-ЯЁа-яё])([А-ЯЁ])\./g)].map((m) => lower(m[1] ?? "")));
  const fw = words(family);
  const fam = fw.length ? key(fw[0]) : null;
  const found = (w: string) => {
    const k = key(w);
    if (qs.has(k)) return true;
    for (const x of qall) if (x.startsWith(k) || (k.length >= 4 && x.includes(k))) return true;
    return false;
  };
  const out: string[] = [];
  for (const w of expand(lower(caption)).match(/[а-яa-z]+(?:-[а-яa-z]+)*/g) ?? []) {
    if (STOP.has(w) || w.length < 2) continue;
    const parts = w.split("-").filter((p) => !STOP.has(p) && p.length > 1);
    if (!found(w.replace(/-/g, "")) && !parts.every(found)) out.push(w);
  }
  for (const w of words(person)) {
    if (w.length < 2 || found(w) || (fam && w.startsWith(fam.slice(0, 4))) || initials.has(w[0] ?? "")) continue;
    out.push(w);
  }
  const qn = nums(quote);
  for (const n of nums(`${caption} ${person}`)) if (!qn.has(n)) out.push(n);
  return out;
}

/** Подпись человека на сайте: годы и строка (строка проверяется и у «только цитаты», она хранится в базе). */
export function podpisCheloveka(fact: { person?: string | null; years?: string | null; summary: string; quote: string; family_name?: string | null }) {
  return shireCitaty([fact.years, fact.summary].filter(Boolean).join(" "), fact.quote, fact.person ?? "", fact.family_name ?? "");
}
