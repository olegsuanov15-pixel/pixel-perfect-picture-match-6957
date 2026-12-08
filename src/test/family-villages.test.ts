import { describe, expect, it } from "vitest";
import { censusShort, censusText, pageRanges, villageRows, withoutHeadings, type CensusVillage } from "@/lib/family-villages";

const v = (name: string, census: CensusVillage["census"], lat: number | null = null): CensusVillage => ({
  village_id: name, name, qualifier: null, kind: null, lat, sources: [], census_dvory: 0, census,
});

describe("сёла по переписи", () => {
  it("убирает заголовки разделов переписи", () => {
    const t = withoutHeadings([
      v("Тагаурских Алдаров", [{ год: 1863, том: null, страницы: ["326"], дворы: 7, "село в переписи": "Тагаурских Алдаров" }]),
      v("Генерала Туганова", [{ год: 1863, том: null, страницы: ["87"], дворы: 1, "село в переписи": "Генерала Туганова" }]),
      v("Карджин", [{ год: 1886, том: "3", страницы: ["16"], дворы: 2, "село в переписи": "Карджин" }]),
    ]);
    expect(t.map((x) => x.name)).toEqual(["Карджин"]);
  });

  it("страницы диапазонами", () => {
    expect(pageRanges(["331", "326", "327", "328"])).toBe("326–328, 331");
  });

  it("том и страница у села по переписи", () => {
    const rows = villageRows([], null, [v("Карджин", [
      { год: 1863, том: null, страницы: ["339", "341"], дворы: 12, "село в переписи": "Карзин" },
      { год: 1886, том: "3", страницы: ["16", "17", "24"], дворы: 20, "село в переписи": "Карджин" },
    ])]);
    expect(censusText(rows[0]!.census)).toBe("по переписи 1863 года 12 дворов (с. 339, 341); 1886 года 20 дворов (т. 3, с. 16, 17, 24)");
    expect(censusShort(rows[0]!.census)).toBe("20 дворов по переписи 1886 года, т. 3, с. 16, 17, 24");
  });
});
