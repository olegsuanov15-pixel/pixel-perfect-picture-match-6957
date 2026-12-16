import { describe, expect, it } from "vitest";
import { kinLinks, originVersions, type BookFact } from "@/lib/book-facts";

const base = { summary: "", quote_only: false, author: "", title: "", year: 2012, printed_page: "1", village: null } as const;
const fact = (over: Partial<BookFact>): BookFact => ({ id: Math.random().toString(), family_id: "t", kind: "kinship", quote: "цитата " + Math.random(), ...base, ...over } as BookFact);

describe("родство в обе стороны", () => {
  const f = fact({ family_id: "t", family_name: "Тедеевы", family_slug: "tedeevy", related_family_id: "b", related_name: "Бязровы", related_slug: "byazrovy", relation: "родственны" });
  it("у Тедеевых видны Бязровы", () => expect(kinLinks([f], "t", "Тедеевы").map((l) => l.name)).toEqual(["Бязровы"]));
  it("у Бязровых видны Тедеевы", () => expect(kinLinks([f], "b", "Бязровы").map((l) => l.name)).toEqual(["Тедеевы"]));
  it("подпись направления без склонения", () => {
    const g = { ...f, relation: "от" as const };
    expect(kinLinks([g], "t", "Тедеевы")[0]!.label).toBe("от них произошли Тедеевы");
    expect(kinLinks([g], "b", "Бязровы")[0]!.label).toBe("произошли от этой фамилии");
  });
});

describe("версии происхождения", () => {
  it("сначала Гутнов, 2012, полная цитата первой; чужие версии не берутся", () => {
    const a = fact({ kind: "origin", source_document_id: "x", year: 2015, quote: "длинная длинная длинная версия" });
    const g1 = fact({ kind: "origin", source_document_id: "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a", quote: "коротко у Гутнова" });
    const g2 = fact({ kind: "origin", source_document_id: "fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a", quote: "полнее всего у Гутнова здесь" });
    const other = fact({ kind: "origin", family_id: "b", related_family_id: "t" });
    expect(originVersions([a, g1, g2, other], "t").map((x) => x.quote)).toEqual([g2.quote, g1.quote, a.quote]);
  });
});
