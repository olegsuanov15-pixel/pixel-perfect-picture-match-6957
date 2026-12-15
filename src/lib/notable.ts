/**
 * Известные представители фамилии (правила, п. 4): только опубликованные записи notable_people,
 * только то, за что человек известен, строго по книге. Подпись источника с годом издания.
 */
export type NotablePerson = {
  id: string;
  person: string;
  years: string | null;
  about: string;
  page: string;
  source_document_id: string;
};
export type NotableRow = { key: string; person: string; years: string; about: string; sources: string[] };
type Draft = NotableRow & { pages: Map<string, string[]> };

/** Книги, из которых берутся известные представители (scripts/nabor/books.json). */
export const NOTABLE_SOURCES: Record<string, string> = {
  "26dcb507-59cb-4169-af1e-da0ce809b04d": "Челехсаты К. С. (авт.-сост.), «Осетия и осетины», 2-е изд., 2009",
  "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a": "Гутнов Ф. Х., «Осетинские фамилии», 2012",
  "95dc7f89-1bfa-44b9-9a72-42d5ad372089": "Гутнов Ф. Х., «Века и люди», вып. 1, 2001",
  "588c42d4-2242-4780-a5ec-87452923f801": "Гутнов Ф. Х., «Века и люди», вып. 2, 2004",
};

/** Годы без длинного тире: «1891—1937» → «1891–1937». */
export function yearsText(years: string | null) {
  return (years ?? "").replace(/(\d|\?)\s*[—-]\s*(\d|\?)/g, "$1–$2").replace(/\s*—\s*/g, "–").trim();
}

/**
 * Сравнение имён: имя и фамилия без отчества и без порядка слов. «Аза Галуева» = «Аза Константиновна Галуева»,
 * «Кантемирова Тереза Махарбековна» = «Тереза Махарбековна Кантемирова».
 */
function personKey(name: string) {
  const words = name
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s.]+/)
    .filter((word) => word.length > 1 && !/(вич|вна|ична|чна)$/.test(word))
    .map((word) => word.replace(/(ов|ев|ин)а$/, "$1"));
  return [...new Set(words)].sort().join("|");
}

/**
 * Один человек из двух книг — одна строка с обеими подписями; описание и годы от самой полной записи.
 * Порядок: сначала с годами (по году), затем остальные по имени.
 */
export function notableRows(people: (NotablePerson & { book?: string })[]): NotableRow[] {
  const rows = new Map<string, Draft>();
  for (const item of people) {
    const key = personKey(item.person);
    const book = item.book ?? NOTABLE_SOURCES[item.source_document_id] ?? "источник";
    let row = rows.get(key);
    if (!row) {
      row = { key, person: item.person, years: yearsText(item.years), about: item.about, sources: [], pages: new Map() };
      rows.set(key, row);
    } else {
      if (item.person.length > row.person.length) row.person = item.person;
      if (!row.years && item.years) row.years = yearsText(item.years);
      if (item.about.length > row.about.length) row.about = item.about;
    }
    // Одна книга — одна подпись со всеми страницами: «…, 2012, с. 303, 329».
    const pages = row.pages.get(book) ?? [];
    if (!pages.includes(item.page)) pages.push(item.page);
    row.pages.set(book, pages);
  }
  const year = (row: NotableRow) => Number(row.years.match(/\d{3,4}/)?.[0] ?? Number.POSITIVE_INFINITY);
  return [...rows.values()]
    .map(({ pages, ...row }) => ({
      ...row,
      sources: [...pages].map(([book, list]) => `${book}, с. ${list.sort((a, b) => Number(a) - Number(b)).join(", ")}`),
    }))
    .sort((a, b) => year(a) - year(b) || a.person.localeCompare(b.person, "ru"));
}
