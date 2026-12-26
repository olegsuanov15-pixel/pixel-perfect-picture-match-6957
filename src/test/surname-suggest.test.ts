import { describe, expect, it } from "vitest";
import { knownFamily, surnamePrefixHits } from "@/lib/family-normalization";

const families = [
  { id: "1", name: "Суановы", aliases: ["Суанов"] },
  { id: "2", name: "Дзагоевы", aliases: [] },
];

describe("surname suggestions", () => {
  it("offers the catalog surname from the first letters", () => {
    expect(surnamePrefixHits(families, "Суан").map((family) => family.name)).toEqual(["Суановы"]);
    expect(knownFamily(families, "Суанова")?.name).toBe("Суановы");
  });

  it("treats a surname outside the catalog as unknown", () => {
    expect(knownFamily(families, "Ивановы")).toBeUndefined();
    expect(surnamePrefixHits(families, "Иван")).toEqual([]);
  });
});
