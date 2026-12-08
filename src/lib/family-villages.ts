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

export type VillageRow = {
  name: string;
  region?: string | null | undefined;
  census: { year: number; dvory: number }[];
  fromTable: boolean;
  /** Село есть только в переписи, точки на карте нет: название как в переписи. */
  asInCensus?: boolean;
};

const key = (s: string) => s.replace(/\s*[(—].*$/, "").trim().toLowerCase().replace(/ё/g, "е");

function censusOf(v: CensusVillage) {
  const by = new Map<number, number>();
  for (const c of v.census) by.set(Number(c.год), (by.get(Number(c.год)) ?? 0) + Number(c.дворы || 0));
  return [...by].sort((a, b) => a[0] - b[0]).map(([year, dvory]) => ({ year, dvory }));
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

/** «по переписи 1863 года 17 дворов, 1886 года 21 двор» */
export function censusText(census: VillageRow["census"]) {
  const parts = census.filter((c) => c.dvory > 0).map((c) => `${c.year} года ${c.dvory} ${dvorWord(c.dvory)}`);
  return parts.length ? `по переписи ${parts.join(", ")}` : "";
}

/** Для «Обзора»: «9 дворов по переписи 1886 года» (последняя перепись с дворами). */
export function censusShort(census: VillageRow["census"]) {
  const last = [...census].reverse().find((c) => c.dvory > 0);
  return last ? `${last.dvory} ${dvorWord(last.dvory)} по переписи ${last.year} года` : "";
}
