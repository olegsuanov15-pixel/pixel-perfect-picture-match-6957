import { describe, expect, it } from "vitest";
import { buildLineage, lineageNames } from "@/lib/lineage";

const families = [
  { id: "suan", name: "Суановы", slug: "suanovy" },
  { id: "dzag", name: "Дзагоевы", slug: "dzagoevy" },
  { id: "para", name: "Парастаевы", slug: "parastaevy" },
  { id: "daur", name: "Дауровы", slug: "daurovy" },
];
const published = new Set(["gutnov"]);

describe("buildLineage", () => {
  it("shows sourced descendants under the family", () => {
    const lineage = buildLineage(
      "suan",
      [{ family_id: "dzag", parent_family_id: "suan", parent_source_card_id: "gutnov" }],
      families,
      published,
    );
    expect(lineage.ancestors).toEqual([]);
    expect(lineage.descendants.map((node) => node.name)).toEqual(["Дзагоевы"]);
  });

  it("shows sourced ancestors above the family, top first", () => {
    const links = [
      { family_id: "dzag", parent_family_id: "suan", parent_source_card_id: "gutnov" },
      { family_id: "para", parent_family_id: "dzag", parent_source_card_id: "gutnov" },
    ];
    const lineage = buildLineage("para", links, families, published);
    expect(lineage.ancestors.map((family) => family.name)).toEqual(["Суановы", "Дзагоевы"]);
    expect(lineageNames(buildLineage("suan", links, families, published))).toEqual(
      new Set(["Дзагоевы", "Парастаевы"]),
    );
  });

  it("drops links without a published source card", () => {
    const lineage = buildLineage(
      "suan",
      [
        { family_id: "dzag", parent_family_id: "suan", parent_source_card_id: "draft-card" },
        { family_id: "daur", parent_family_id: "suan", parent_source_card_id: null },
      ],
      families,
      published,
    );
    expect(lineage.descendants).toEqual([]);
  });

  it("survives a cycle in the data", () => {
    const lineage = buildLineage(
      "suan",
      [
        { family_id: "dzag", parent_family_id: "suan", parent_source_card_id: "gutnov" },
        { family_id: "suan", parent_family_id: "dzag", parent_source_card_id: "gutnov" },
      ],
      families,
      published,
    );
    expect(lineage.ancestors.map((family) => family.name)).toEqual(["Дзагоевы"]);
    expect(lineage.descendants.map((node) => node.name)).toEqual(["Дзагоевы"]);
  });
});
