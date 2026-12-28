import { describe, expect, it } from "vitest";
import { familyMatches } from "@/lib/family-normalization";
import { shortSpellingSource } from "@/components/ironkarta/surname-input";

const families = [
  { id: "1", name: "Дряевы", aliases: ["Меладзе", "Дряйтæ"] },
  { id: "2", name: "Мелаевы", aliases: ["Меладзе", "Мелатæ"] },
  { id: "3", name: "Суановы", aliases: ["Суантæ"] },
];

describe("familyMatches: одно написание у нескольких фамилий", () => {
  it("Меладзе ведёт к двум фамилиям", () => {
    expect(familyMatches(families, "Меладзе").map((f) => f.name)).toEqual(["Дряевы", "Мелаевы"]);
  });
  it("написание одной фамилии и название ведут к одной", () => {
    expect(familyMatches(families, "Суантæ").map((f) => f.name)).toEqual(["Суановы"]);
    expect(familyMatches(families, "суанова").map((f) => f.name)).toEqual(["Суановы"]);
  });
  it("название сильнее чужого написания", () => {
    const withClash = [...families, { id: "4", name: "Меладзе", aliases: [] }];
    expect(familyMatches(withClash, "Меладзе").map((f) => f.name)).toEqual(["Меладзе"]);
  });
  it("неизвестная форма ни к чему не ведёт", () => {
    expect(familyMatches(families, "Иванов")).toEqual([]);
  });
});

describe("shortSpellingSource", () => {
  it("сокращает подпись Челехсаты и не трогает АС-ИР", () => {
    expect(shortSpellingSource("написание: Челехсаты, «Осетия и осетины», 2009, словарь «Осетинские фамилии», с. 891")).toBe("Челехсаты, 2009, с. 891");
    expect(shortSpellingSource("АС-ИР 2023, №201")).toBe("АС-ИР 2023, №201");
  });
});
