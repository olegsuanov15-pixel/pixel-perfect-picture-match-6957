import hiddenJson from "@/data/sela-skryty.json";
import { splitHomeVillages } from "@/data/village-places";

/**
 * Сёла без источника (решение владельца 8.12.2026, п. 9): перед запуском скрыты с сайта, из базы не удалены.
 * Список: docs/sela-bez-istochnika.md, данные src/data/sela-skryty.json (family_id → записи home_villages),
 * пересчёт scripts/razbor/sela_bez_istochnika.py. Скрытие идёт на сервере, где читается family_details,
 * поэтому село пропадает везде сразу: страница фамилии, страница села, карта, родословная.
 */
const HIDDEN = hiddenJson as Record<string, string[]>;

export function visibleVillages<T extends { home_villages: string[] | null }>(familyId: string, details: T): T;
export function visibleVillages<T extends { home_villages: string[] | null }>(familyId: string, details: T | null): T | null;
export function visibleVillages<T extends { home_villages: string[] | null }>(familyId: string, details: T | null): T | null {
  const hidden = HIDDEN[familyId];
  if (!details || !hidden) return details;
  const set = new Set(hidden);
  return { ...details, home_villages: (details.home_villages ?? []).filter((v) => !set.has(v)) };
}

/** Село фамилии из таблиц (public_family_villages): только село, источник и дворы по переписям, без имён людей. */
export type CensusVillage = {
  village_id: string;
  name: string;
  qualifier: string | null;
  kind: string | null;
  lat: number | null;
  sources: { source: string; page: string | null }[];
  census_dvory: number;
  census: { год: number; том: string | null; страницы: string[]; дворы: number; "село в переписи": string }[];
};

/**
 * Заголовки разделов переписи 1863 года, а не названия сёл (решение владельца 9.12.2026): «Аул Тагаурских алдаров»
 * (с. 326) открывает список алдаров, «Аул генерала Туганова» (с. 87) назван по владельцу. С сайта убраны везде,
 * в таблицах сёл остаются.
 */
export const CENSUS_HEADINGS = new Set(["Тагаурских Алдаров", "Генерала Туганова"]);

export function withoutHeadings(table: CensusVillage[]): CensusVillage[] {
  return table
    .filter((v) => !CENSUS_HEADINGS.has(v.name))
    .map((v) => ({ ...v, census: v.census.filter((c) => !CENSUS_HEADINGS.has(c["село в переписи"])) }));
}

/** Дворы одной переписи: год, том (у 1886 года), печатные страницы. */
export type CensusCount = { year: number; dvory: number; tom?: string | null; pages?: string[] };

export type VillageRow = {
  name: string;
  region?: string | null | undefined;
  census: CensusCount[];
  fromTable: boolean;
  /** Село есть только в переписи, точки на карте нет: название как в переписи. */
  asInCensus?: boolean;
};

const key = (s: string) => s.replace(/\s*[(—].*$/, "").trim().toLowerCase().replace(/ё/g, "е");

function censusOf(v: CensusVillage): CensusCount[] {
  const by = new Map<string, CensusCount>();
  for (const c of v.census) {
    const year = Number(c.год), tom = c.том ? String(c.том) : null;
    const k = `${year}|${tom ?? ""}`;
    const cur = by.get(k) ?? { year, tom, dvory: 0, pages: [] };
    cur.dvory += Number(c.дворы || 0);
    cur.pages = [...new Set([...(cur.pages ?? []), ...(c.страницы ?? []).map(String)])];
    by.set(k, cur);
  }
  return [...by.values()].sort((a, b) => a.year - b.year || Number(a.tom ?? 0) - Number(b.tom ?? 0));
}

/** «326–328, 331»: три и больше подряд идущих страниц одним диапазоном. */
export function pageRanges(pages: string[]) {
  const nums = [...new Set(pages.map(Number).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j]! + 1) j++;
    if (j - i >= 2) { out.push(`${nums[i]}–${nums[j]}`); i = j; } else out.push(`${nums[i]}`);
  }
  return out.join(", ");
}

/** «т. 3, с. 16, 17» или «с. 87» (перепись 1863 года в одном томе). */
export function censusWhere(c: CensusCount) {
  const pages = c.pages?.length ? pageRanges(c.pages) : "";
  return [c.tom ? `т. ${c.tom}` : "", pages ? `с. ${pages}` : ""].filter(Boolean).join(", ");
}

/**
 * Родовые сёла страницы: сначала записи family_details (как раньше, без скрытых), у совпавшего по названию села
 * из таблиц дворы по переписи; потом сёла таблиц, которых в записях нет (их источник или перепись).
 */
export function villageRows(homeVillages: string[], region: string | null | undefined, table: CensusVillage[]): VillageRow[] {
  const byKey = new Map(table.map((v) => [key(v.name), v] as const));
  const used = new Set<string>();
  const rows: VillageRow[] = homeVillages.map((name) => {
    // Запись может назвать несколько сёл («Брут, Даргавс, Хумалаг»): дворы показываются у записи, если село одно.
    const names = splitHomeVillages(name).names.map(key);
    const hits = names.flatMap((n) => (byKey.has(n) ? [byKey.get(n)!] : []));
    hits.forEach((t) => used.add(t.village_id));
    return { name, region, census: hits.length === 1 && names.length === 1 ? censusOf(hits[0]!) : [], fromTable: false };
  });
  for (const t of table) {
    if (used.has(t.village_id)) continue;
    rows.push({ name: t.qualifier ? `${t.name} (${t.qualifier})` : t.name, census: censusOf(t), fromTable: true, asInCensus: t.lat == null && !t.sources.length });
  }
  return rows;
}

function dvorWord(n: number) {
  const a = n % 100, b = n % 10;
  if (a >= 11 && a <= 14) return "дворов";
  return b === 1 ? "двор" : b >= 2 && b <= 4 ? "двора" : "дворов";
}

/** «по переписи 1863 года 17 дворов (с. 326–328); 1886 года 21 двор (т. 3, с. 16, 17)» */
export function censusText(census: VillageRow["census"]) {
  const parts = census.filter((c) => c.dvory > 0).map((c) => {
    const where = censusWhere(c);
    return `${c.year} года ${c.dvory} ${dvorWord(c.dvory)}${where ? ` (${where})` : ""}`;
  });
  return parts.length ? `по переписи ${parts.join("; ")}` : "";
}

/** Для «Обзора»: «9 дворов по переписи 1886 года, т. 3, с. 16» (последняя перепись с дворами, все её тома). */
export function censusShort(census: VillageRow["census"]) {
  const withDvory = census.filter((c) => c.dvory > 0);
  const last = withDvory[withDvory.length - 1];
  if (!last) return "";
  const same = withDvory.filter((c) => c.year === last.year);
  const dvory = same.reduce((n, c) => n + c.dvory, 0);
  const where = same.map(censusWhere).filter(Boolean).join("; ");
  return `${dvory} ${dvorWord(dvory)} по переписи ${last.year} года${where ? `, ${where}` : ""}`;
}
