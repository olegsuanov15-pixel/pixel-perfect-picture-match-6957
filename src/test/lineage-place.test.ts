import { describe, expect, it } from "vitest";
import { placeFromQuote } from "@/lib/lineage-place";

const known = new Set(["унал", "тли", "кемулта", "ксурт"]);
const brothers =
  "Все они основали свои фамилии. Дауровы поселились в Даргавском ущелье, Цаллаговы — в Нижнем Унале, а Мисиковы ушли на равнину.";

describe("placeFromQuote", () => {
  it("takes the place of this family only", () => {
    expect(placeFromQuote("Дауровы", brothers, known)).toEqual({
      name: "Даргавское ущелье",
      phrase: "в Даргавском ущелье",
    });
    expect(placeFromQuote("Цаллаговы", brothers, known)).toEqual({
      name: "Нижний Унал",
      phrase: "в Нижнем Унале",
    });
    expect(placeFromQuote("Мисиковы", brothers, known)).toEqual({
      name: "равнина",
      phrase: "на равнину",
    });
  });

  it("follows the founder named in the quote", () => {
    const quote = "Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых";
    expect(placeFromQuote("Дзагоевы", quote, known)).toEqual({
      name: "Кемульта",
      phrase: "в Кемульти",
    });
  });

  it("ignores origins, other families and non-places", () => {
    expect(
      placeFromQuote(
        "Суановы",
        "Туда из с. Ксурт Алагирского ущелья в поисках земли перебрался предок фамилии Суан.",
        known,
      ),
    ).toBeNull();
    expect(
      placeFromQuote("Бугаевы", "Предками Бугаевых были Цагараевы, жившие в Цмити.", known),
    ).toBeNull();
    expect(
      placeFromQuote(
        "Парастаевы",
        "От Загоя пошла фамилия Дзагоевых, а позже от них выделились Парастаевы.",
        known,
      ),
    ).toBeNull();
  });

  it("keeps the source form when the nominative is unknown", () => {
    expect(placeFromQuote("Абаевы", "Абаевы переселились в Зарамаге.", known)).toEqual({
      name: null,
      phrase: "в Зарамаге",
    });
  });
});
