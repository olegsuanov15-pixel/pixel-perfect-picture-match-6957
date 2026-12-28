import { describe, expect, it } from "vitest";
import { pageTitle } from "@/data/demo";
import { matchesSurname, publicMarks, sourcedHistories, surnameSuggestions } from "@/lib/catalog-rules";
describe("Catalog rules", () => {
  const family = { id: "1", name: "Суановы", slug: "suanovy", aliases: ["Суанов", "Суанова"] };
  it("finds Суановы by surname or alias without case sensitivity", () => {
    expect(matchesSurname(family, " СУАНОВ ")).toBe(true);
    expect(matchesSurname(family, "Кокаев")).toBe(false);
  });
  it("publishes only approved participant marks with consent", () => {
    const base = {
      family_id: "1",
      country: "Испания",
      city: "Барселона",
      latitude: null,
      longitude: null,
    };
    expect(
      publicMarks([
        { ...base, id: "approved", status: "approved", consent_to_publish: true },
        { ...base, id: "pending", status: "pending", consent_to_publish: true },
        { ...base, id: "rejected", status: "rejected", consent_to_publish: true },
        { ...base, id: "no-consent", status: "approved", consent_to_publish: false },
      ]).map((p) => p.id),
    ).toEqual(["approved"]);
  });
  it("shows only published editorial history supported by published sources", () => {
    expect(
      sourcedHistories([
        {
          id: "sourced",
          published: true,
          family_history_sources: [{ history_sources: { published: true } }],
        },
        { id: "no-source", published: true, family_history_sources: [] },
        {
          id: "draft",
          published: false,
          family_history_sources: [{ history_sources: { published: true } }],
        },
        {
          id: "unpublished-source",
          published: true,
          family_history_sources: [{ history_sources: { published: false } }],
        },
      ]).map((h) => h.id),
    ).toEqual(["sourced"]);
  });
});

describe("surnameSuggestions", () => {
  const list = [
    { id: "1", name: "Суановы", slug: "suanovy", aliases: [] },
    { id: "2", name: "Дзагоевы", slug: "dzagoevy", aliases: ["Загоевы"] },
    { id: "3", name: "Суанаевы", slug: "suanaevy", aliases: [] },
    { id: "4", name: "Бесуановы", slug: "besuanovy", aliases: [] },
  ];
  it("finds the surname from its short, lowercase or Latin form, exact match first", () => {
    expect(surnameSuggestions(list, "Суанов").map((f) => f.name)).toEqual(["Суановы", "Бесуановы"]);
    expect(surnameSuggestions(list, "суановы")[0]?.name).toBe("Суановы");
    expect(surnameSuggestions(list, "Suanov")[0]?.name).toBe("Суановы");
  });
  it("puts names that start with the query before names that only contain it", () => {
    expect(surnameSuggestions(list, "Суан").map((f) => f.name)).toEqual(["Суанаевы", "Суановы", "Бесуановы"]);
  });
  it("searches aliases and waits for two letters", () => {
    expect(surnameSuggestions(list, "Загоев").map((f) => f.name)).toEqual(["Дзагоевы"]);
    expect(surnameSuggestions(list, "С")).toEqual([]);
  });
});

describe("pageTitle", () => {
  it("names the site once", () => {
    expect(pageTitle("Суановы")).toBe("Суановы · Иронкарта");
    expect(pageTitle("Иронкарта · цифровая карта Осетии")).toBe("Иронкарта · цифровая карта Осетии");
  });
});

import { sourceLinkLabel } from "@/lib/surname-rules";
describe("подпись ссылки на источник", () => {
  it("словами, не адресом", () => {
    expect(sourceLinkLabel("https://lostosetia.ru/object/153/")).toBe("Смотреть на «Потерянной Осетии»");
    expect(sourceLinkLabel("https://search.rsl.ru/ru/record/01005418931")).toBe("Смотреть в РГБ");
    expect(sourceLinkLabel("https://example.org/x")).toBe("Открыть источник");
    expect(sourceLinkLabel("не адрес")).toBe("");
  });
});
