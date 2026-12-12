import { splitHomeVillages } from "@/data/village-places";
import { placeKey } from "./villages";
import { censusWhere, type CensusCount, type CensusVillage } from "./family-villages";
import SPELLINGS from "@/data/sela-napisaniya.json";

/**
 * Вкладка «Селения» на странице фамилии (решения владельца 10.12.2026). Сверху вниз, пустые блоки не показываются:
 * 1. «Родовое село»: только село, о котором источник прямо говорит, что род оттуда вышел или его основал
 *    (home_village_sources с role «родовое», цитатой и страницей; scripts/sela/klassifikaciya.py). Два таких села, где
 *    одно — «откуда» (order 0), другое — «куда» (order 1), идут цепочкой по преданию: Ксурт → Тли.
 * 2. «Переселения»: сёла, куда род переселился (role «переселение» или факт «Переселения»), и цитаты фактов.
 * 3. «Где ещё жил род»: остальные сёла старого списка с источником (role «жил», прежняя подпись источника, таблица
 *    сёл фамилии) и сёла, которые источник называет у фамилии.
 * 4. «По переписям 1863 и 1886 годов»: все сёла из переписей с дворами, томом и страницей, по убыванию дворов.
 * Сёла старого списка без всякого источника не показываются (в базе остаются): hidden.
 * Версия (решение владельца 12.12.2026): запись с version (цитата «по другой версии», «по преданию», «произошли от»,
 * «выделились из», «разделились на») показывается с пометкой «версия» в любом блоке; в цепочку не входит и идёт после
 * основного родового села. Село с версией происхождения и отдельной записью «жил» стоит в обоих блоках (Мизур у Елоевых).
 */

export type HomeVillageSource = {
  url?: string;
  kind?: string;
  page?: string;
  credit?: string;
  source?: string;
  village?: string;
  note?: string;
  context?: string;
  role?: "родовое" | "переселение" | "жил";
  order?: number;
  quote?: string;
  version?: boolean;
};
export type Credit = { text: string; url?: string };

export type VillageStep = {
  name: string;
  /** Подпись села: своё уточнение из записи или источника («Алагирское ущелье») или одно ущелье фамилии. */
  gorge: string;
  census: CensusCount[];
  credits: Credit[];
  /** Цитата источника о происхождении (только у родового села). */
  quote?: string;
  order?: number;
  /** Версия источника, не основная: пометка «версия». */
  version?: boolean;
};
/** Совместимость с прежним названием типа. */
export type OriginStep = VillageStep;

export type NamedVillage = VillageStep;
export type CensusRow = { name: string; total: number; census: CensusCount[]; credits?: Credit[] };

/** Перепись как источник записи: «Именной список… 1863 года», «Посемейные списки… 1886». */
const isCensusBook = (text: string) => /Именной список|Посемейные списки|перепис/i.test(text);

export type VillageBlocks = {
  origins: VillageStep[];
  /** Два родовых села цепочкой по преданию (предок пришёл из первого во второе). */
  chain: boolean;
  moved: VillageStep[];
  named: NamedVillage[];
  census: CensusRow[];
  /** Сёла старого списка без источника: не показываются. */
  hidden: string[];
};

/** Написания одного села (village_aliases, решения владельца 9.12 и 12.12.2026): ключ синонима → ключ основного названия. */
const ALIAS: Record<string, string> = Object.fromEntries(
  Object.entries((SPELLINGS as { aliases: Record<string, string> }).aliases).map(([alias, main]) => [baseKey(alias), baseKey(main)]),
);
function baseKey(value: string) {
  return placeKey(value.replace(/\([^)]*\)/g, " ").split(/\s[—–-]\s/)[0]!).replace(/\s+/g, " ").trim();
}
const key = (value: string) => {
  const k = baseKey(value);
  return ALIAS[k] ?? k;
};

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
  const of = (name: string) => sources.filter((s) => s.kind !== "памятник" && s.village && key(s.village) === key(name));
  const ver = (s: HomeVillageSource | undefined) => (s?.version ? { version: true } : {});
  // Родовое: сначала основная запись, версия — если другой нет.
  const originOf = (entries: HomeVillageSource[]) =>
    entries.find((s) => s.role === "родовое" && s.quote && !s.version) ?? entries.find((s) => s.role === "родовое" && s.quote);
  const creditOf = (s: HomeVillageSource): Credit[] => (s.credit || s.source ? [{ text: (s.credit || s.source)!, ...(s.url ? { url: s.url } : {}) }] : []);
  // Одна книга в двух форматах подписи («Марзоев И. Т., «Фамилии Осетии. Вып. 4», 2024, с. 491» и «Марзоев (сост.)
  // «Фамилии Осетии», вып. 4 (2024), с. 489»): остаётся первая. Ключ: автор, год, выпуск.
  const bookKey = (text: string) => {
    // «Потерянная Осетия», объект 88 и Потерянная Осетия — один источник: кавычки и номер объекта не различают.
    const head = text.replace(/[«»]/g, "").replace(/,?\s*(?:с\.|объект)\s.*$/, "");
    return [head.match(/^[А-ЯЁ«][а-яё]+/)?.[0] ?? head, head.match(/(?:19|20)\d\d/)?.[0] ?? "", head.match(/[Вв]ып\.\s*(\d+)/)?.[1] ?? ""].join("|");
  };
  const uniqueCredits = (list: Credit[]) => {
    const out = new Map<string, Credit>();
    for (const c of list) if (!out.has(bookKey(c.text))) out.set(bookKey(c.text), c);
    return [...out.values()];
  };
  const moved = movedTo(input.migrationSummaries);

  const origins: VillageStep[] = [];
  const movedSteps: VillageStep[] = [];
  const named: NamedVillage[] = [];
  const censusEntries: CensusRow[] = [];
  const hidden: string[] = [];
  const seen = new Set<string>();

  for (const raw of input.homeVillages) {
    if (!raw.trim()) continue;
    const parts = raw.split(/\s*→\s*/);
    for (const part of parts) {
      const own = ownNote(part);
      for (const name of splitHomeVillages(part).names) {
        if (seen.has(key(name))) continue;
        seen.add(key(name));
        const entries = of(name);
        const table = tableByKey.get(key(name));
        if (table) usedTable.add(table.village_id);
        const census = table ? censusOf(table) : [];
        const context = entries.find((s) => s.context)?.context ?? "";
        const gorge = own || context || (parts.length === 1 ? familyGorge(input.region, input.gorgeHint?.(name)) : "");
        const base = { name, gorge, census };
        const origin = originOf(entries);
        if (origin) {
          origins.push({ ...base, credits: creditOf(origin), quote: origin.quote!, order: origin.order ?? 1, ...ver(origin) });
          const lived = entries.find((s) => s.role === "жил");
          if (lived) named.push({ ...base, credits: creditOf(lived), ...(lived.quote ? { quote: lived.quote } : {}), ...ver(lived) });
          continue;
        }
        const move = entries.find((s) => s.role === "переселение");
        if (move || moved.has(stem(name))) {
          const quoted = entries.find((s) => s.role === "переселение" && s.quote);
          movedSteps.push({ ...base, credits: uniqueCredits(entries.filter((s) => s.role !== "жил").flatMap(creditOf)), ...(quoted ? { quote: quoted.quote! } : {}), ...ver(quoted) });
          continue;
        }
        // Источник: подпись в home_village_sources (кроме переписи) или книга/сайт в таблице сёл фамилии.
        const bookCredits = uniqueCredits([
          ...(table?.sources ?? []).map((t) => ({ text: t.page ? `${t.source}, с. ${t.page}` : t.source })),
          ...entries.flatMap(creditOf).filter((c) => !isCensusBook(c.text)),
        ]);
        if (bookCredits.length) {
          const quoted = entries.find((s) => s.role === "жил" && s.quote);
          // Цитата идёт со своим источником первым.
          const credits = quoted ? uniqueCredits([...creditOf(quoted), ...bookCredits]) : bookCredits;
          named.push({ ...base, credits, ...(quoted ? { quote: quoted.quote! } : {}), ...ver(quoted) });
          continue;
        }
        const censusCredits = entries.flatMap(creditOf).filter((c) => isCensusBook(c.text));
        if (census.length || censusCredits.length) {
          if (!table) censusEntries.push({ name, total: 0, census: [], credits: censusCredits });
          continue;
        }
        hidden.push(name);
      }
    }
  }
  for (const t of input.table) {
    if (usedTable.has(t.village_id) || !t.sources.length) continue;
    const name = t.qualifier ? `${t.name} (${t.qualifier})` : t.name;
    const tableCredits = t.sources.map((s) => ({ text: s.page ? `${s.source}, с. ${s.page}` : s.source }));
    // Село, найденное в книге вне старого списка: версия происхождения идёт в «Родовое село» (Мизур у Елоевых).
    const origin = originOf(of(t.name));
    if (origin) origins.push({ name, gorge: "", census: censusOf(t), credits: creditOf(origin), quote: origin.quote!, order: origin.order ?? 1, ...ver(origin) });
    const quoted = of(t.name).find((s) => s.role === "жил" && s.quote) ?? (origin ? of(t.name).find((s) => s.role === "жил") : undefined);
    if (origin && !quoted) continue;
    named.push({
      name,
      gorge: "",
      census: censusOf(t),
      // При версии происхождения источник таблицы — это сама версия; в «жил» идёт только своя запись.
      credits: quoted ? (origin ? creditOf(quoted) : uniqueCredits([...creditOf(quoted), ...tableCredits])) : tableCredits,
      ...(quoted?.quote ? { quote: quoted.quote } : {}),
      ...ver(quoted),
    });
  }
  // Основные родовые сёла раньше версий; цепочка по преданию (сначала село «откуда») только из основных.
  origins.sort((a, b) => Number(!!a.version) - Number(!!b.version) || (a.order ?? 1) - (b.order ?? 1));
  const main = origins.filter((o) => !o.version);
  const chain = main.length === 2 && main[0]!.order === 0 && main[1]!.order !== 0;
  const census: CensusRow[] = input.table
    .map((t) => ({ name: t.qualifier ? `${t.name} (${t.qualifier})` : t.name, census: censusOf(t) }))
    .filter((row) => row.census.length)
    .map((row) => ({ ...row, total: Math.max(...row.census.map((c) => c.dvory)) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"));
  const listed = new Set(census.map((row) => key(row.name)));
  for (const entry of censusEntries) if (!listed.has(key(entry.name))) census.push(entry);
  return { origins, chain, moved: movedSteps, named, census, hidden };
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

/** Все показанные сёла вкладки (для сравнения «до и после»). */
export function allVillageNames(blocks: VillageBlocks) {
  return [...blocks.origins, ...blocks.moved, ...blocks.named].map((v) => v.name).concat(blocks.census.map((v) => v.name));
}
