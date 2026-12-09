import { splitHomeVillages } from "@/data/village-places";
import { placeKey } from "./villages";
import { censusWhere, type CensusCount, type CensusVillage } from "./family-villages";

/**
 * Вкладка «Селения» на странице фамилии (решение владельца 10.12.2026): три блока сверху вниз.
 * 1. «Родовое село»: записи родовых сёл фамилии (family_details.home_villages), кроме тех, куда, по опубликованному
 *    факту «Переселения», род переселился позже. Цепочка «А → Б» идёт как есть; село, из которого по полю
 *    «Родоначальник» пришёл предок («Четыре брата из Ксурта»), стоит первым, и из двух сёл выходит цепочка Ксурт → Тли.
 * 2. «Переселения»: сёла из записей, названные местом переселения, факты «Переселения» с цитатой и сёла, которые
 *    источник называет у фамилии без слов о происхождении («Также названы в источниках»).
 * 3. «По переписям 1863 и 1886 годов»: все сёла из переписей с дворами, томом и страницей, по убыванию дворов.
 * Ничего из прежнего списка не пропадает: каждое село попадает хотя бы в один блок.
 */

export type HomeVillageSource = { url?: string; kind?: string; page?: string; credit?: string; source?: string; village?: string; note?: string; context?: string };
export type Credit = { text: string; url?: string };

export type OriginStep = {
  /** Название, как в записи, без пояснения: «Ксурт», «Чесельти, Сыгъдта». */
  name: string;
  /** Подпись села: своё уточнение из записи («Алагирское ущелье») или одно ущелье фамилии. */
  gorge: string;
  census: CensusCount[];
  credits: Credit[];
};
export type OriginItem = { raw: string; steps: OriginStep[]; about: string };

export type NamedVillage = { name: string; credits: Credit[]; census: CensusCount[] };
export type CensusRow = { name: string; total: number; census: CensusCount[]; credits?: Credit[] };

/** Перепись как источник записи: «Именной список… 1863 года», «Посемейные списки… 1886». */
const isCensusBook = (text: string) => /Именной список|Посемейные списки|перепис/i.test(text);

export type VillageBlocks = {
  origins: OriginItem[];
  /** Два родовых села одной цепочкой по преданию (предок пришёл из первого во второе). */
  chain: boolean;
  /** Записи родовых сёл, которые по фактам «Переселения» — места переселения. */
  moved: OriginItem[];
  /** Сёла, названные у фамилии в источнике, без слов о происхождении. */
  named: NamedVillage[];
  census: CensusRow[];
};

const key = (value: string) => placeKey(value.replace(/\([^)]*\)/g, " ").split(/\s[—–-]\s/)[0]!).replace(/\s+/g, " ").trim();

/** Основа слова для склонений: «Камунта» и «в Камунту», «Ардон» и «в Ардоне». */
const stem = (value: string) => {
  const k = placeKey(value);
  return k.length > 4 ? k.slice(0, -1) : k;
};

function censusOf(v: CensusVillage): CensusCount[] {
  const by = new Map<string, CensusCount>();
  for (const c of v.census) {
    const year = Number(c.год);
    const tom = c.том ? String(c.том) : null;
    const k = `${year}|${tom ?? ""}`;
    const cur = by.get(k) ?? { year, tom, dvory: 0, pages: [] };
    cur.dvory += Number(c.дворы || 0);
    cur.pages = [...new Set([...(cur.pages ?? []), ...(c.страницы ?? []).map(String)])];
    by.set(k, cur);
  }
  return [...by.values()].filter((c) => c.dvory > 0).sort((a, b) => a.year - b.year || Number(a.tom ?? 0) - Number(b.tom ?? 0));
}

/** Части региона фамилии: «Мамисонское ущелье · Ксурт» → ущелье; «А; Б» — два разных ущелья. */
const isArea = (part: string) => /ущель|обществ|район|долин|Осетия|Двалети|Туалети/i.test(part);

/**
 * Подпись по региону фамилии. «Ущелье · общество» верна для всех сёл фамилии. Название села в регионе
 * («Мамисонское ущелье · Ксурт») не подпись: отбрасывается. Если ущелий несколько («А; Б»), берётся то, что совпадает
 * с ущельем самого села (gorgeHint, по «Потерянной Осетии»), иначе подписи нет: склеивать оба нельзя.
 */
export function familyGorge(region: string | null | undefined, gorgeHint?: string) {
  const text = (region ?? "").trim();
  if (!text) return "";
  const variants = text.split(/\s*;\s*/).map((variant) =>
    variant
      .split(/\s*·\s*/)
      .filter((part) => isArea(part))
      .join(" · "),
  ).filter(Boolean);
  if (variants.length === 1) return variants[0]!;
  if (!gorgeHint) return "";
  const hint = stem(gorgeHint.split(/\s+/)[0] ?? "");
  return variants.find((variant) => placeKey(variant).startsWith(hint)) ?? "";
}

/** Своё уточнение из записи: «Луар (Алагирское ущелье)» → «Алагирское ущелье»; «Лет (на Джоджоре)» → «на Джоджоре». */
function ownNote(part: string) {
  return [...part.matchAll(/\(([^)]*)\)/g)].map((m) => (m[1] ?? "").trim()).filter(Boolean).join(", ");
}

/** Пояснение записи после тире: «Ксурт — село четырёх братьев-предков» → «село четырёх братьев-предков». */
function aboutOf(raw: string) {
  return raw.match(/\s[—–]\s(.*)$/)?.[1]?.trim() ?? "";
}

/**
 * Сёла, куда род переселился, по кратким пересказам фактов «Переселения»: после глагола переселения
 * («переселились», «выселились», «перебрался», «ушли») все «в X» до конца предложения, кроме «в X ущелье/общество».
 */
export function movedTo(summaries: string[]) {
  const out = new Set<string>();
  for (const summary of summaries) {
    for (const sentence of summary.split(/(?<=[.!?])\s+/)) {
      const verb = sentence.search(/пересел\S*|высел\S*|перебрал\S*|(?<![а-яё])ушл\S*|(?<![а-яё])ушёл|переш[её]л\S*|переехал\S*/i);
      if (verb < 0) continue;
      const rest = sentence.slice(verb);
      for (const m of rest.matchAll(/(?<![А-ЯЁа-яё])в(?:о)?\s+(?:с\.\s*|село\s+|селение\s+|аул\s+|местечко\s+)?([А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ][а-яё-]+)?)(?!\s+(?:ущел|обществ))/g)) {
        out.add(stem(m[1]!.split(/\s+/)[0]!));
      }
    }
  }
  return out;
}

/** «Четыре брата из Ксурта» → основа «ксурт»: село, откуда пришёл предок. */
export function progenitorFrom(progenitor: string | null | undefined) {
  const m = (progenitor ?? "").match(/(?<![А-ЯЁа-яё])из\s+(?:с\.\s*|села\s+|аула\s+)?([А-ЯЁ][а-яё-]+)/);
  return m ? stem(m[1]!.replace(/[аы]$/, "")) : "";
}

export function villageBlocks(input: {
  homeVillages: string[];
  region: string | null | undefined;
  progenitor?: string | null | undefined;
  sources?: unknown;
  table: CensusVillage[];
  migrationSummaries: string[];
  /** Ущелье села по «Потерянной Осетии», для фамилий с несколькими ущельями. */
  gorgeHint?: ((name: string) => string | undefined) | undefined;
}): VillageBlocks {
  const sources = (Array.isArray(input.sources) ? input.sources : []) as HomeVillageSource[];
  const tableByKey = new Map(input.table.map((v) => [key(v.name), v] as const));
  const usedTable = new Set<string>();
  const creditsOf = (name: string): Credit[] => {
    const k = key(name);
    return sources
      .filter((s) => s.kind !== "памятник" && s.village && key(s.village) === k && (s.credit || s.source))
      .map((s) => ({ text: (s.credit || s.source)!, ...(s.url ? { url: s.url } : {}) }));
  };
  const step = (part: string, single: boolean): OriginStep => {
    const name = part.replace(/\([^)]*\)/g, " ").split(/\s[—–]\s/)[0]!.replace(/\s+/g, " ").trim();
    const names = splitHomeVillages(part).names;
    const hits = names.flatMap((n) => (tableByKey.has(key(n)) ? [tableByKey.get(key(n))!] : []));
    hits.forEach((t) => usedTable.add(t.village_id));
    const own = ownNote(part);
    // Ущелье по источнику села (home_village_sources.context), если в самой записи его нет.
    const context = sources.find((s) => s.kind !== "памятник" && s.village && key(s.village) === key(name) && s.context)?.context ?? "";
    const gorge = own || context || (single ? familyGorge(input.region, input.gorgeHint?.(names[0] ?? name)) : "");
    return { name, gorge, census: hits.length === 1 && names.length === 1 ? censusOf(hits[0]!) : [], credits: names.flatMap(creditsOf) };
  };
  const moved = movedTo(input.migrationSummaries);
  const from = progenitorFrom(input.progenitor);
  const origins: OriginItem[] = [];
  const movedItems: OriginItem[] = [];
  const censusEntries: CensusRow[] = [];
  for (const raw of input.homeVillages) {
    if (!raw.trim()) continue;
    const parts = raw.split(/\s*→\s*/);
    const item: OriginItem = { raw, about: aboutOf(raw), steps: parts.map((part) => step(part, parts.length === 1)) };
    const names = parts.length === 1 ? splitHomeVillages(raw).names : [];
    // Переселение: одно село записи названо в факте местом переселения и не оно родина предка.
    const isMoved = names.length > 0 && names.every((n) => moved.has(stem(n)) && stem(n) !== from);
    // Источник записи только перепись: это село переписи, а не родовое (Зильги у Кулаевых по «Именному списку… 1863 года»).
    const credits = item.steps.flatMap((s) => s.credits);
    const fromCensus = parts.length === 1 && credits.length > 0 && credits.every((c) => isCensusBook(c.text));
    if (fromCensus) censusEntries.push({ name: item.steps[0]!.name, total: 0, census: item.steps[0]!.census, credits });
    else (isMoved ? movedItems : origins).push(item);
  }
  // Село, из которого пришёл предок, — первым.
  const first = from ? origins.findIndex((item) => item.steps.length === 1 && stem(item.steps[0]!.name).startsWith(from)) : -1;
  if (first > 0) origins.unshift(...origins.splice(first, 1));
  const chain = first >= 0 && origins.length === 2 && origins.every((item) => item.steps.length === 1);

  const named: NamedVillage[] = [];
  for (const t of input.table) {
    if (usedTable.has(t.village_id) || !t.sources.length) continue;
    named.push({
      name: t.qualifier ? `${t.name} (${t.qualifier})` : t.name,
      census: censusOf(t),
      credits: t.sources.map((s) => ({ text: s.page ? `${s.source}, с. ${s.page}` : s.source })),
    });
  }
  const census: CensusRow[] = input.table
    .map((t) => ({ name: t.qualifier ? `${t.name} (${t.qualifier})` : t.name, census: censusOf(t) }))
    .filter((row) => row.census.length)
    .map((row) => ({ ...row, total: Math.max(...row.census.map((c) => c.dvory)) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"));
  // Записи с переписью-источником, которых нет в таблице под тем же названием: в конец блока переписей.
  const listed = new Set(census.map((row) => key(row.name)));
  for (const entry of censusEntries) if (!listed.has(key(entry.name))) census.push(entry);
  return { origins, chain, moved: movedItems, named, census };
}

function dvorWord(n: number) {
  const a = n % 100, b = n % 10;
  if (a >= 11 && a <= 14) return "дворов";
  return b === 1 ? "двор" : b >= 2 && b <= 4 ? "двора" : "дворов";
}

/** «есть в переписи 1863 года (с. 151), 1886 года (т. 3, с. 16)» */
export function inCensus(census: CensusCount[]) {
  if (!census.length) return "";
  return `есть в переписи ${census.map((c) => `${c.year} года (${censusWhere(c)})`).join(", ")}`;
}

/** «1886 год: 21 двор, т. 3, с. 16, 17» — строки переписей у села. */
export function censusLines(census: CensusCount[]) {
  return census.map((c) => `${c.year} год: ${c.dvory} ${dvorWord(c.dvory)}${censusWhere(c) ? `, ${censusWhere(c)}` : ""}`);
}

/** Все сёла вкладки в одном списке (для сравнения «до и после» и для «Основных селений» на «Обзоре»). */
export function allVillageNames(blocks: VillageBlocks) {
  return [
    ...blocks.origins.flatMap((item) => item.steps.map((s) => s.name)),
    ...blocks.moved.flatMap((item) => item.steps.map((s) => s.name)),
    ...blocks.named.map((v) => v.name),
    ...blocks.census.map((v) => v.name),
  ];
}
