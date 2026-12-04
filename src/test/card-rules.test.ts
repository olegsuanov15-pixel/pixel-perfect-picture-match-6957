import { describe, expect, it } from "vitest";
import { cardRuleError, cardSave } from "@/lib/surname-rules";

const ok = { title: "Происхождение фамилии", source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 365" };

describe("card house rules", () => {
  it("accepts a title without an author and a caption with the edition year", () => {
    expect(cardRuleError(ok)).toBeNull();
    expect(cardRuleError({ title: "Роспись 1859 года", source_title: "Марзоев И. Т. (сост.) «Фамилии Осетии. Вып. 4» (СОИГСИ, 2024), с. 32–47" })).toBeNull();
  });
  it("rejects the author in the title", () => {
    expect(cardRuleError({ ...ok, title: "Гутнов: происхождение фамилии" })).toMatch(/автора/);
    expect(cardRuleError({ ...ok, title: "По Гутнову Ф. Х." })).toMatch(/автора/);
    expect(cardRuleError({ ...ok, title: "Происхождение (Ф. Х. Гутнов)" })).toMatch(/автора/);
  });
  it("rejects a printed edition without a year", () => {
    expect(cardRuleError({ ...ok, source_title: "Гутнов Ф. Х., «Осетинские фамилии», с. 365" })).toMatch(/год/);
    expect(cardRuleError({ ...ok, source_title: "«Фамилии Осетии», Вып. 4, с. 32" })).toMatch(/год/);
  });
  it("leaves web pages and people named in the story alone", () => {
    expect(cardRuleError({ title: "Нар — родина Коста Хетагурова", source_title: "Потерянная Осетия: Нар. Дом Коста Хетагурова" })).toBeNull();
    expect(cardRuleError({ title: "Качмазовы в Южной Осетии сегодня", source_title: "Республика РСО: «Фамильное разнообразие Южной Осетии»" })).toBeNull();
    expect(cardRuleError({ title: "Потомки Бисолтана Кайтмазова", source_title: ok.source_title })).toBeNull();
  });
  it("is enforced by the save schema", () => {
    const card = { family_id: "00000000-0000-4000-8000-000000000000", type: "version", summary: "Текст", source_url: "", sort_order: 0, status: "draft", origin: "admin" };
    expect(cardSave.safeParse({ ...card, ...ok }).success).toBe(true);
    expect(cardSave.safeParse({ ...card, ...ok, title: "По Гутнову" }).success).toBe(false);
  });
});
