import { describe, expect, it } from "vitest";
import { BOOK_FACT_TITLE, factsOf, showSummary, type BookFact } from "@/lib/book-facts";

const fact = (over: Partial<BookFact>): BookFact => ({
  id: "1", family_id: "f", kind: "list", quote: "ОСЕТИНСКИЕ ФАМИЛИИ … Абайтæ – Абаевы, Абашвили",
  summary: "Названа в словаре «Осетинские фамилии». Осетинская форма: Абайтæ. Грузинская: Абашвили.",
  quote_only: false, author: "Челехсаты К.", title: "Осетия и осетины", year: 2009, printed_page: "885", village: null, ...over,
});

describe("блок «В списках фамилий»", () => {
  it("есть заголовок блока без длинного тире", () => {
    expect(BOOK_FACT_TITLE.list).toBe("В списках фамилий");
    expect(BOOK_FACT_TITLE.list).not.toContain("—");
  });
  it("факты списка своей фамилии отделены от остальных блоков", () => {
    const rows = [fact({}), fact({ id: "2", kind: "village" }), fact({ id: "3", family_id: "g" })];
    expect(factsOf(rows, "list", "f").map((r) => r.id)).toEqual(["1"]);
  });
  it("пересказ с формами показывается рядом с цитатой", () => {
    expect(showSummary(fact({}))).toBe(true);
  });
});
