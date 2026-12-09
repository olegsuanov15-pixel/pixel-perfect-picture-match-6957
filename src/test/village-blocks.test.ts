import { describe, expect, it } from "vitest";
import { allVillageNames, familyGorge, inCensus, movedTo, progenitorFrom, villageBlocks } from "@/lib/village-blocks";
import type { CensusVillage } from "@/lib/family-villages";

const census = (name: string, year: number, dvory: number, pages: string[], tom: string | null = null): CensusVillage => ({
  village_id: `id-${name}`,
  name,
  qualifier: null,
  kind: null,
  lat: 43,
  sources: [],
  census_dvory: dvory,
  census: [{ год: year, том: tom, страницы: pages, дворы: dvory, "село в переписи": name }],
});

describe("вкладка «Селения»: три блока", () => {
  it("Суановы: родовые Ксурт → Тли цепочкой, Ардон и Кадисар только в переписях", () => {
    const blocks = villageBlocks({
      homeVillages: ["Тли (Мамисонское ущелье) — где жили Суановы", "Ксурт — село четырёх братьев-предков"],
      region: "Мамисонское ущелье",
      sources: [{ kind: "селение", village: "Ксурт", context: "Алагирское ущелье", credit: "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 365" }],
      progenitor: "Четыре брата из Ксурта",
      table: [census("Ардон", 1863, 1, ["151"]), census("Кадисар", 1863, 1, ["176"])],
      migrationSummaries: [],
    });
    expect(blocks.origins.map((o) => o.steps[0]!.name)).toEqual(["Ксурт", "Тли"]);
    expect(blocks.chain).toBe(true);
    expect(blocks.origins[0]!.steps[0]!.gorge).toBe("Алагирское ущелье");
    expect(blocks.origins[1]!.steps[0]!.gorge).toBe("Мамисонское ущелье");
    expect(blocks.origins[0]!.about).toBe("село четырёх братьев-предков");
    expect(blocks.origins[0]!.steps[0]!.credits).toEqual([{ text: "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 365" }]);
    expect(blocks.census.map((c) => c.name)).toEqual(["Ардон", "Кадисар"]);
    expect(blocks.moved).toEqual([]);
  });

  it("склеенный регион «ущелье · село» не попадает в подпись, два ущелья «А; Б» не ставятся оба", () => {
    expect(familyGorge("Мамисонское ущелье · Ксурт")).toBe("Мамисонское ущелье");
    expect(familyGorge("Куртатинское ущелье · Цимитинское общество")).toBe("Куртатинское ущелье · Цимитинское общество");
    expect(familyGorge("Алагирское ущелье; Трусовское ущелье")).toBe("");
    expect(familyGorge("Алагирское ущелье; Трусовское ущелье", "Трусовское ущелье")).toBe("Трусовское ущелье");
  });

  it("Кулаевы: Ардон и Салугардан по факту «Переселения» уходят во второй блок, Дагом остаётся родовым", () => {
    const summaries = [
      "После отмежевания земли аллагирцам часть Кулаевых переселилась в Ардон, а часть в Салугардан.",
      "Потомки Кула жили в ауле Дагом, затем из-за нехватки земли переселились в аул Чиса.",
      "Кулаевы, Караевы, Габуевы и Себетовы жили в Дагоме, затем из-за нехватки земли ушли в Дигорское ущелье в Лезгор, а позже Габуевы переселились в Камунту, Кулаевы в Дунту.",
    ];
    const moved = movedTo(summaries);
    expect(moved.has("ардо")).toBe(true);
    expect(moved.has("дигор")).toBe(false);
    const blocks = villageBlocks({
      homeVillages: ["Дагом (Алагирское общество)", "Лезгор → Дунта", "Ардон", "Салугардан", "Зильги"],
      region: "",
      table: [],
      migrationSummaries: summaries,
    });
    expect(blocks.origins.map((o) => o.raw)).toEqual(["Дагом (Алагирское общество)", "Лезгор → Дунта", "Зильги"]);
    expect(blocks.moved.map((o) => o.raw)).toEqual(["Ардон", "Салугардан"]);
    expect(blocks.chain).toBe(false);
  });

  it("перепись по убыванию дворов, ни одно село не пропадает", () => {
    const table = [census("Б", 1886, 3, ["5"], "2"), census("А", 1886, 12, ["7", "8", "9"], "3"), { ...census("Кадгарон", 1886, 0, []), census: [], sources: [{ source: "Марзоев", page: "128" }] }];
    const blocks = villageBlocks({ homeVillages: ["Тиб"], region: "Куртатинское ущелье", table, migrationSummaries: [] });
    expect(blocks.census.map((c) => c.name)).toEqual(["А", "Б"]);
    expect(blocks.named.map((n) => n.name)).toEqual(["Кадгарон"]);
    expect(new Set(allVillageNames(blocks))).toEqual(new Set(["Тиб", "А", "Б", "Кадгарон"]));
    expect(inCensus(blocks.census[0]!.census)).toBe("есть в переписи 1886 года (т. 3, с. 7–9)");
  });

  it("запись с переписью-источником уходит в блок переписей", () => {
    const blocks = villageBlocks({
      homeVillages: ["Дагом", "Зильги"],
      region: "",
      sources: [{ kind: "селение", village: "Зильги", credit: "Марзоев И. Т., Габолаев З. П., «Именной список… 1863 года», 2021, с. 285" }],
      table: [],
      migrationSummaries: [],
    });
    expect(blocks.origins.map((o) => o.raw)).toEqual(["Дагом"]);
    expect(blocks.census.map((c) => [c.name, c.credits?.[0]?.text])).toEqual([["Зильги", "Марзоев И. Т., Габолаев З. П., «Именной список… 1863 года», 2021, с. 285"]]);
  });

  it("родина предка из поля «Родоначальник»", () => {
    expect(progenitorFrom("Четыре брата из Ксурта")).toBe("ксур");
    expect(progenitorFrom("Цаллаг")).toBe("");
  });
});
