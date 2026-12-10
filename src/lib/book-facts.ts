/**
 * Факты из книг (book_facts, статус published; задание 10.12, пп. 2–3): переселения, события, памятники рода,
 * места. Гость читает их только через узкую функцию public_book_facts. Цитата хранится дословно; при показе
 * снимаются только переносы строк и переносы слов набора («Святей- шему» → «Святейшему»).
 */
import { shortBook } from "./page-sources";

export type BookFactKind = "migration" | "event" | "monument" | "village";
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
};

export const BOOK_FACT_TITLE: Record<BookFactKind, string> = {
  migration: "Переселения",
  event: "События",
  monument: "Памятники рода",
  village: "Места рода",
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
  const label = shortBook(`${fact.author ?? ""} ${fact.title}`).label;
  const withYear = fact.year && !/\b\d{4}\b/.test(label) ? `${label}, ${fact.year}` : label;
  return fact.printed_page ? `${withYear}, с. ${fact.printed_page}` : withYear;
}

/** Пересказ показывается, только если проверка не нашла в нём ничего сверх цитаты. */
export const showSummary = (fact: BookFact) => !fact.quote_only && fact.summary.trim().length > 0 && !repeatsQuote(fact.summary, fact.quote);

/** Пересказ почти дословно повторяет цитату (решение владельца 10.12.2026): тогда показывается только цитата. */
export function repeatsQuote(summary: string, quote: string) {
  const words = (text: string) => (text.toLowerCase().replace(/ё/g, "е").match(/[а-яa-zæ]{4,}/g) ?? []).map((w) => w.slice(0, 5));
  const own = words(summary);
  if (!own.length) return true;
  const inQuote = new Set(words(cleanQuote(quote)));
  return own.filter((w) => inQuote.has(w)).length / own.length >= 0.75;
}

export function factsOf(facts: BookFact[], kind: BookFactKind) {
  return facts.filter((fact) => fact.kind === kind);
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
