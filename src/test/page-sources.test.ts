import { describe, expect, it } from "vitest";
import { pageSources, shortBook } from "@/lib/page-sources";

const gutnov = { id: "g", type: "book", source_title: "Гутнов Ф. Х. «Осетинские фамилии». Владикавказ: Респект, 2012. 536 с.", source_url: "https://search.rsl.ru/ru/record/01005418931" };

describe("pageSources", () => {
  it("groups every source of the page by book: cards, lineage, census, notable people, monuments", () => {
    const groups = pageSources({
      cards: [{ source_title: "Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 7", source_url: "https://search.rsl.ru/ru/record/01005418931" }],
      lineage: { root: null, versions: [] },
      related: [{ name: "Беслекоевы", slug: "b", stub: false, evidence: [{ claimId: "1", quote: "", page: "9", card: gutnov }] },
        { name: "Агузаты", slug: "a", stub: false, evidence: [{ claimId: "2", quote: "", page: "511", card: gutnov }] }],
      censusVillages: [
        { sources: [], census: [{ год: 1863, том: null, страницы: ["206", "207"] }, { год: 1886, том: "8", страницы: ["76", "77"] }] },
        { sources: [], census: [{ год: 1886, том: "5", страницы: ["134"] }] },
      ],
      notable: [{ source_document_id: "fdb", page: "12" }],
      notableBooks: { fdb: "Гутнов Ф. Х., «Осетинские фамилии», 2012" },
      monuments: [{ id: 116 }],
    });
    expect(groups.map((g) => `${g.label}: ${g.detail}`)).toEqual([
      "Гутнов, 2012: с. 7, 9, 12, 511",
      "Перепись 1863: с. 206, 207",
      "Перепись 1886: т. 5, с. 134; т. 8, с. 76, 77",
      "«Потерянная Осетия»: объект 116",
    ]);
    expect(groups[0]!.url).toContain("rsl.ru");
  });

  it("puts the family tradition last and names books shortly", () => {
    expect(shortBook("Воспоминания С. С. Суанова «Мои предки», семейный архив · по семейному преданию Суановых").label).toBe("Семейное предание Суановых");
    expect(shortBook("Марзоев И. Т. (сост.) «Фамилии Осетии. Вып. 6. Ч. I» (СОИГСИ, 2025)").label).toBe("Марзоев, «Фамилии Осетии», вып. 6, ч. I");
    expect(shortBook("Гутнов Ф. Х. «Века и люди: Из истории осетинских сел и фамилий». Вып. 2. Владикавказ: Ир, 2004.").label).toBe("Гутнов, «Века и люди», вып. 2, 2004");
  });
});
