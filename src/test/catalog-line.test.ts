import { describe, expect, it } from "vitest";
import { catalogLine, NO_DATA, shorten, type CatalogSummaryRow } from "@/lib/catalog-line";

const row = (over: Partial<CatalogSummaryRow> = {}): CatalogSummaryRow => ({
  family_id: "x", villages: [], fact_count: 0, list_count: 0, first_fact: null, ...over,
});

describe("строка каталога (28.12.2026)", () => {
  it("пусто только без сёл и без фактов", () => {
    expect(catalogLine([], row())).toBe(NO_DATA);
    expect(catalogLine([], undefined)).toBe(NO_DATA);
  });
  it("сёла из переписей, по убыванию дворов, без заголовков переписи", () => {
    const r = row({ villages: [{ name: "Генерала Туганова", qualifier: null, dvory: 9 }, { name: "Хумалаг", qualifier: null, dvory: 5 }, { name: "Заманкул", qualifier: null, dvory: 4 }] });
    expect(catalogLine([], r)).toBe("Хумалаг · Заманкул");
  });
  it("родовые сёла первыми, без повторов", () => {
    const r = row({ villages: [{ name: "Ардон", qualifier: null, dvory: 1 }, { name: "Тли", qualifier: null, dvory: 0 }] });
    expect(catalogLine(["Тли (Мамисонское ущелье) — где жили Кадзаевы"], r)).toBe("Тли (Мамисонское ущелье) · Ардон");
  });
  it("у тёзок уточнение", () => {
    expect(catalogLine([], row({ villages: [{ name: "Фазикау", qualifier: "Кударское ущелье", dvory: 2 }] }))).toBe("Фазикау (Кударское ущелье)");
  });
  it("сокращения ущелий раскрываются", () => {
    expect(catalogLine([], row({ villages: [{ name: "Цамад", qualifier: "алагир", dvory: 8 }] }))).toBe("Цамад (Алагирское ущелье)");
    expect(catalogLine([], row({ villages: [{ name: "Дзуарикау", qualifier: "дзуарикауск", dvory: 1 }] }))).toBe("Дзуарикау");
  });
  it("больше четырёх сёл: остальные числом", () => {
    const villages = ["А", "Б", "В", "Г", "Д", "Е"].map((name, i) => ({ name, qualifier: null, dvory: 9 - i }));
    expect(catalogLine([], row({ villages }))).toBe("А · Б · В · Г и ещё 2 села");
  });
  it("без сёл: первый факт, иначе число фактов, иначе списки", () => {
    expect(catalogLine([], row({ fact_count: 2, first_fact: "Все Гаевы Осетии являются потомками Гая." }))).toBe("Все Гаевы Осетии являются потомками Гая.");
    expect(catalogLine([], row({ fact_count: 5 }))).toBe("5 фактов из книг");
    expect(catalogLine([], row({ fact_count: 1 }))).toBe("1 факт из книг");
    expect(catalogLine([], row({ fact_count: 3 }))).toBe("3 факта из книг");
    expect(catalogLine([], row({ list_count: 1 }))).toBe("Есть в списках фамилий");
  });
  it("без сводки: как раньше, по родовым сёлам", () => {
    expect(catalogLine([], null)).toBe(NO_DATA);
    expect(catalogLine(["Тли — где жили"], null)).toBe("Тли");
  });
  it("длинный факт обрезается по слову", () => {
    const t = "слово ".repeat(40).trim();
    const s = shorten(t);
    expect(s.length).toBeLessThanOrEqual(141);
    expect(s.endsWith("слово…")).toBe(true);
  });
});
