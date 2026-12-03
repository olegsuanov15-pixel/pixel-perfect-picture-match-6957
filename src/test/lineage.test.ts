import { describe, expect, it } from "vitest";
import { buildLineage, lineageNames, type LineageClaim } from "@/lib/lineage";

const families = [
  { id: "suan", name: "Суановы", slug: "suanovy" },
  { id: "dzag", name: "Дзагоевы", slug: "dzagoevy" },
  { id: "para", name: "Парастаевы", slug: "parastaevy" },
  { id: "daur", name: "Дауровы", slug: "daurovy", is_stub: true },
  { id: "misik", name: "Мисиковы", slug: "misikovy" },
];
const ancestors = [
  { id: "a-suan", name: "Суан", village: "Ксурт" },
  { id: "a-daur", name: "Даур", village: "Ксурт" },
  { id: "a-misik", name: "Мисик", village: "Ксурт" },
];
const cards = [
  { id: "gutnov", type: "version", source_title: "Гутнов Ф. Х., Осетинские фамилии, 2012, с. 365", source_url: "" },
  { id: "lost", type: "version", source_title: "Потерянная Осетия: Тли", source_url: "https://lostosetia.ru/object/153/" },
];
let n = 0;
const claim = (relation: string, subject: [string, string], object: [string, string], card = "gutnov"): LineageClaim => ({
  id: `c${++n}`,
  relation,
  subject_family_id: subject[0] === "f" ? subject[1] : null,
  subject_ancestor_id: subject[0] === "a" ? subject[1] : null,
  object_family_id: object[0] === "f" ? object[1] : null,
  object_ancestor_id: object[0] === "a" ? object[1] : null,
  source_card_id: card,
  quote: "цитата",
  page: card === "gutnov" ? "365" : null,
});
const claims = [
  claim("descends_from", ["f", "suan"], ["a", "a-suan"]),
  claim("sibling_of", ["a", "a-daur"], ["a", "a-suan"]),
  claim("sibling_of", ["a", "a-daur"], ["a", "a-suan"], "lost"),
  claim("sibling_of", ["a", "a-misik"], ["a", "a-suan"]),
  claim("descends_from", ["f", "daur"], ["a", "a-daur"]),
  claim("descends_from", ["f", "misik"], ["a", "a-misik"]),
  claim("branched_from", ["f", "dzag"], ["f", "suan"]),
  claim("branched_from", ["f", "para"], ["f", "dzag"]),
];

describe("buildLineage", () => {
  it("puts the brothers under one node with their families and branches", () => {
    const { root } = buildLineage("suan", claims, ancestors, families, cards);
    expect(root?.name).toBe("Братья из с. Ксурт");
    expect(root?.children.map((node) => node.name)).toEqual(["Суан", "Даур", "Мисик"]);
    const suanovy = root?.children[0]?.children[0];
    expect(suanovy?.current).toBe(true);
    expect(suanovy?.children[0]?.name).toBe("Дзагоевы");
    expect(suanovy?.children[0]?.children[0]?.name).toBe("Парастаевы");
    expect(root?.children[1]?.evidence).toHaveLength(2);
  });

  it("shows the same tree from a stub family, with its own source line", () => {
    const { root } = buildLineage("daur", claims, ancestors, families, cards);
    const daurovy = root?.children.find((node) => node.name === "Даур")?.children[0];
    expect(daurovy?.current).toBe(true);
    expect(daurovy?.stub).toBe(true);
    expect(daurovy?.evidence[0]?.card.source_title).toContain("с. 365");
    // Суан's line on the Дауровы page shows only the claims that tie him to Даур.
    expect(root?.children.find((node) => node.name === "Суан")?.evidence).toHaveLength(2);
  });

  it("climbs branches up to the founder", () => {
    const tree = buildLineage("para", claims, ancestors, families, cards);
    expect(lineageNames(tree)).toEqual(new Set(["Суановы", "Дзагоевы", "Парастаевы", "Дауровы", "Мисиковы"]));
  });

  it("drops claims whose source card is not published", () => {
    expect(buildLineage("suan", claims, ancestors, families, []).root).toBeNull();
  });

  it("survives a cycle in the data", () => {
    const loop = [claim("branched_from", ["f", "dzag"], ["f", "suan"]), claim("branched_from", ["f", "suan"], ["f", "dzag"])];
    expect(() => buildLineage("suan", loop, ancestors, families, cards)).not.toThrow();
  });
});
