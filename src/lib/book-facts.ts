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
  village: "Места",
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
export const showSummary = (fact: BookFact) => !fact.quote_only && fact.summary.trim().length > 0;

export function factsOf(facts: BookFact[], kind: BookFactKind) {
  return facts.filter((fact) => fact.kind === kind);
}

/** Факт о месте или памятнике на странице села: фамилия этого села и сверенное название села. */
export function villageFacts(facts: BookFact[], familyIds: Set<string>, villageKey: (name: string) => string, name: string) {
  const key = villageKey(name);
  return facts.filter((fact) => familyIds.has(fact.family_id) && fact.village && villageKey(fact.village) === key);
}
