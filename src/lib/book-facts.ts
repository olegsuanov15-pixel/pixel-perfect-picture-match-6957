/**
 * Факты из книг (book_facts, статус published; задание 10.12, пп. 2–3): переселения, события, памятники рода,
 * места. Гость читает их только через узкую функцию public_book_facts. Цитата хранится дословно; при показе
 * снимаются только переносы строк и переносы слов набора («Святей- шему» → «Святейшему»).
 */
import { shortBook } from "./page-sources";

export type BookFactKind = "migration" | "event" | "monument" | "village" | "origin" | "kinship" | "person" | "list";
export type BookFact = {
  id: string;
  family_id: string;
  kind: BookFactKind;
  summary: string;
  quote: string;
  quote_only: boolean;
  author: string | null;
  title: string;
  year: number | null;
  printed_page: string | null;
  village: string | null;
  /** Родство (origin, kinship): вторая фамилия; факт виден на страницах обеих (решение владельца 15.12.2026). */
  related_family_id?: string | null;
  relation?: "от" | "ветвь" | "родственны" | null;
  related_name?: string | null;
  related_slug?: string | null;
  family_name?: string | null;
  family_slug?: string | null;
  /** Известные люди (person): имя как в источнике и годы. */
  person?: string | null;
  years?: string | null;
  source_document_id?: string | null;
};

export const BOOK_FACT_TITLE: Record<BookFactKind, string> = {
  migration: "Переселения",
  event: "События",
  monument: "Памятники рода",
  village: "Места рода",
  origin: "Происхождение",
  kinship: "Родственные фамилии",
  person: "Известные люди",
  list: "В списках фамилий",
};

/** Переносы набора: строчная буква, дефис, пробел или конец строки, строчная буква. */
export function cleanQuote(text: string) {
  return text
    .replace(/(\p{Ll})-[ \t]*\r?\n[ \t]*(\p{Ll})/gu, "$1$2")
    .replace(/(\p{Ll})-[ \t]{1,3}(\p{Ll})/gu, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Подпись источника: «Гутнов, 2012, с. 247», «Марзоев, «Фамилии Осетии», вып. 5, 2025, с. 219». */
export function factSource(fact: Pick<BookFact, "author" | "title" | "year" | "printed_page">) {
  const book = shortBook(`${fact.author ?? ""} ${fact.title}`);
  // Переписи: название списка и том, без года издания («Посемейные списки 1886 года, т. 3, с. 26»).
  const tom = fact.title.match(/Т\.\s*(\d+)/)?.[1];
  const census = book.key === "census1886" ? `Посемейные списки 1886 года${tom ? `, т. ${tom}` : ""}` : book.key === "census1863" ? "Именной список 1863 года" : null;
  const label = census ?? book.label;
  const withYear = !census && fact.year && !/\b\d{4}\b/.test(label) ? `${label}, ${fact.year}` : label;
  return fact.printed_page ? `${withYear}, с. ${fact.printed_page}` : withYear;
}

/** Пересказ показывается, только если проверка не нашла в нём ничего сверх цитаты. */
/** Сводка переписи 1863 или 1886 года: цитаты нет (в переписи только имена), в поле цитаты сама сводка. */
export const censusSummary = (fact: Pick<BookFact, "quote" | "summary">) => fact.quote.trim() === fact.summary.trim();

export const showSummary = (fact: BookFact) => censusSummary(fact) || !fact.quote_only && fact.summary.trim().length > 0 && !repeatsQuote(fact.summary, fact.quote);

/** Пересказ почти дословно повторяет цитату (решение владельца 10.12.2026): тогда показывается только цитата. */
export function repeatsQuote(summary: string, quote: string) {
  const words = (text: string) => (text.toLowerCase().replace(/ё/g, "е").match(/[а-яa-zæ]{4,}/g) ?? []).map((w) => w.slice(0, 5));
  const own = words(summary);
  if (!own.length) return true;
  const inQuote = new Set(words(cleanQuote(quote)));
  return own.filter((w) => inQuote.has(w)).length / own.length >= 0.75;
}

/** Факты своей фамилии: родство приходит и с чужих страниц (вторая сторона связи), в остальные блоки оно не идёт. */
export function factsOf(facts: BookFact[], kind: BookFactKind, familyId?: string) {
  return facts.filter((fact) => fact.kind === kind && (!familyId || fact.family_id === familyId));
}

const GUTNOV_2012 = "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a";

/**
 * «Происхождение»: все версии из источников рядом, ни одна не выбирается и не сливается (решение владельца 15.12.2026).
 * Сначала Гутнов, 2012, самая полная цитата первой; дальше остальные книги по году, полные раньше коротких.
 */
export function originVersions(facts: BookFact[], familyId: string) {
  const gutnov = (fact: BookFact) => (fact.source_document_id === GUTNOV_2012 ? 0 : 1);
  return uniqueQuotes(factsOf(facts, "origin", familyId)).sort(
    (a, b) => gutnov(a) - gutnov(b) || (gutnov(a) ? (a.year ?? 9999) - (b.year ?? 9999) : 0) || b.quote.length - a.quote.length,
  );
}

export type KinLink = { familyId: string; name: string; slug: string; label: string; facts: BookFact[] };

/**
 * «Родственные фамилии»: только родство, которое источник называет прямо, с цитатой. Связь видна с обеих сторон:
 * у Тедеевых Бязровы, у Бязровых Тедеевы. Подписи без склонения имён.
 */
export function kinLinks(facts: BookFact[], familyId: string, familyName: string): KinLink[] {
  const links = new Map<string, KinLink>();
  for (const fact of facts) {
    if ((fact.kind !== "origin" && fact.kind !== "kinship") || !fact.related_family_id) continue;
    const own = fact.family_id === familyId;
    if (!own && fact.related_family_id !== familyId) continue;
    const otherId = own ? fact.related_family_id : fact.family_id;
    const name = (own ? fact.related_name : fact.family_name) ?? "";
    const slug = (own ? fact.related_slug : fact.family_slug) ?? "";
    if (!name || !slug || otherId === familyId) continue;
    const label =
      fact.relation === "от" ? (own ? `от них произошли ${familyName}` : "произошли от этой фамилии")
      : fact.relation === "ветвь" ? (own ? `от них отделилась ветвь ${familyName}` : "ветвь этой фамилии")
      : "родственная фамилия";
    const link = links.get(otherId) ?? { familyId: otherId, name, slug, label, facts: [] };
    link.facts.push(fact);
    links.set(otherId, link);
  }
  return [...links.values()]
    .map((link) => ({ ...link, facts: uniqueQuotes(link.facts) }))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

/** Названия села у факта: как в книге и русская форма в кавычках («Гуыбатыхъæу «Губатикау»» → оба). */
export function factVillageNames(raw: string | null) {
  if (!raw) return [];
  const inner = [...raw.matchAll(/«([^»]+)»|\(([^)]+)\)/g)].map((m) => (m[1] ?? m[2])!.trim());
  const outer = raw.replace(/«[^»]*»/g, "").replace(/\s*\([^)]*\)/g, "").trim();
  return [...new Set([outer, ...inner].filter(Boolean))];
}

/** Факт о месте или памятнике на странице села: фамилия этого села и сверенное название села. */
export function villageFacts(facts: BookFact[], familyIds: Set<string>, villageKey: (name: string) => string, ...names: string[]) {
  const keys = new Set(names.map(villageKey));
  return uniqueQuotes(facts.filter((fact) => familyIds.has(fact.family_id) && factVillageNames(fact.village).some((name) => keys.has(villageKey(name)))));
}

/** Одна цитата у нескольких фамилий села показывается один раз; цитата, целиком входящая в другую, не повторяется. */
export function uniqueQuotes(facts: BookFact[]) {
  const flat = (text: string) => cleanQuote(text).toLocaleLowerCase("ru").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const kept: { fact: BookFact; text: string }[] = [];
  for (const fact of [...facts].sort((a, b) => b.quote.length - a.quote.length)) {
    const text = flat(fact.quote);
    if (!kept.some((item) => item.text.includes(text))) kept.push({ fact, text });
  }
  const order = new Map(facts.map((fact, index) => [fact.id, index]));
  return kept.map((item) => item.fact).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}
