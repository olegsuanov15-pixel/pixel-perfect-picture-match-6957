import { describe, expect, it } from "vitest";
import { censusSummary, cleanQuote, factSource, showSummary, villageFacts, type BookFact } from "@/lib/book-facts";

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

describe("название села у факта", () => {
  it("берёт форму из книги и русскую в кавычках или скобках", async () => {
    const { factVillageNames } = await import("@/lib/book-facts");
    expect(factVillageNames("Гуыбатыхъæу «Губатикау»")).toEqual(["Гуыбатыхъæу", "Губатикау"]);
    expect(factVillageNames("Цæйхъæу (Цей)")).toEqual(["Цæйхъæу", "Цей"]);
    expect(factVillageNames(null)).toEqual([]);
  });
});

describe("повторы цитат на странице села", () => {
  it("оставляет полную цитату один раз", async () => {
    const { uniqueQuotes } = await import("@/lib/book-facts");
    const rows = [fact({ id: "a", quote: "Жилые башни Кучиевых (6)." }), fact({ id: "b", family_id: "g", quote: "Жилые башни Кучиевых (6). Особенный интерес вызывает ганах." }), fact({ id: "c", family_id: "g", quote: "Жилые башни Кучиевых (6)." })];
    expect(uniqueQuotes(rows).map((r) => r.id)).toEqual(["b"]);
  });
});

describe("сводки переписей (шаг 4, 28.12.2026)", () => {
  const census = {
    id: "c1", family_id: "f1", kind: "village" as const, quote_only: false, author: "Архивная служба РСО-А; ЦГА РСО-А",
    title: "Посемейные списки населённых пунктов Владикавказского округа Терской области на 1886 год. Т. 3", year: 2014,
    printed_page: "26", village: null,
    summary: "В 1886 году Авцаговы жили в селе Карджин: 1 двор.", quote: "В 1886 году Авцаговы жили в селе Карджин: 1 двор.",
  };
  it("подпись: список и том, без года издания", () => {
    expect(factSource(census)).toBe("Посемейные списки 1886 года, т. 3, с. 26");
    expect(factSource({ ...census, author: "Марзоев И. Т., Габолаев З. П.", title: "Именной список туземцам мужского пола Осетинского округа… 1863 года", year: 2021, printed_page: "165" }))
      .toBe("Именной список 1863 года, с. 165");
  });
  it("сводка показывается пересказом, без кавычек цитаты", () => {
    expect(censusSummary(census)).toBe(true);
    expect(showSummary(census)).toBe(true);
    expect(censusSummary({ ...census, quote: "В с. Джимара проживали Берозовы" })).toBe(false);
  });
});
