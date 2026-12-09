import { describe, expect, it } from "vitest";
import { cleanQuote, factSource, showSummary, villageFacts, type BookFact } from "@/lib/book-facts";

const fact = (over: Partial<BookFact> = {}): BookFact => ({
  id: "1", family_id: "f", kind: "migration", summary: "Пересказ", quote: "Цитата", quote_only: false,
  author: "Гутнов Ф. Х.", title: "Осетинские фамилии", year: 2012, printed_page: "247", village: null, ...over,
});

describe("факты из книг", () => {
  it("снимает переносы набора, не трогая слова", () => {
    expect(cleanQuote("в донесении Святей- \nшему Синоду")).toBe("в донесении Святейшему Синоду");
    expect(cleanQuote("в с. Ок-  рокана")).toBe("в с. Окрокана");
    expect(cleanQuote("Кабардино- Балкарии")).toBe("Кабардино- Балкарии");
  });
  it("подпись источника с годом издания и страницей", () => {
    expect(factSource(fact())).toBe("Гутнов, 2012, с. 247");
    expect(factSource(fact({ title: "Века и люди: Из истории осетинских сел и фамилий. Вып. 2", year: 2004, printed_page: "92" }))).toBe("Гутнов, «Века и люди», вып. 2, 2004, с. 92");
    expect(factSource(fact({ author: "Марзоев И. Т. (сост.); СОИГСИ ВНЦ РАН", title: "Фамилии Осетии. Вып. 5. Сборник сведений", year: 2025, printed_page: "219" }))).toBe("Марзоев, «Фамилии Осетии», вып. 5, 2025, с. 219");
    expect(factSource(fact({ author: "Цагаева А. Дз.", title: "Топонимия Северной Осетии. Часть 2 (Словарь географических названий)", year: 1975, printed_page: "52" }))).toBe("Цагаева, «Топонимия Северной Осетии», ч. 2, 1975, с. 52");
  });
  it("пересказ с добавлениями не показывается", () => {
    expect(showSummary(fact({ quote_only: true }))).toBe(false);
    expect(showSummary(fact())).toBe(true);
  });
  it("на странице села только факты её фамилий и её названия", () => {
    const key = (s: string) => s.toLowerCase();
    const rows = [fact({ id: "a", village: "Кобан" }), fact({ id: "b", family_id: "x", village: "Кобан" }), fact({ id: "c", village: "Даргавс" })];
    expect(villageFacts(rows, new Set(["f"]), key, "Кобан").map((r) => r.id)).toEqual(["a"]);
  });
});
