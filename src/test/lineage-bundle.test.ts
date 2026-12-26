import { describe, expect, it } from "vitest";
import { collectLineageNeighborhood } from "@/lib/lineage-bundle";
import type { LineageClaim } from "@/lib/lineage";

const claim = (id: string, rest: Partial<LineageClaim>): LineageClaim => ({
  id,
  relation: "branched_from",
  subject_family_id: null,
  subject_ancestor_id: null,
  object_family_id: null,
  object_ancestor_id: null,
  source_card_id: "card",
  quote: "",
  page: null,
  ...rest,
});

describe("lineage neighborhood", () => {
  it("follows the family through its ancestors and stops at unrelated claims", async () => {
    const rows = [
      claim("1", { relation: "branched_from", subject_family_id: "b", object_family_id: "a" }),
      claim("2", { relation: "descends_from", subject_family_id: "b", object_ancestor_id: "x" }),
      claim("3", { relation: "descends_from", subject_ancestor_id: "x", object_ancestor_id: "y" }),
      claim("4", { relation: "descends_from", subject_family_id: "c", object_ancestor_id: "y" }),
      claim("9", { relation: "branched_from", subject_family_id: "d", object_family_id: "e" }),
    ];
    const seen: string[][] = [];
    const neighborhood = await collectLineageNeighborhood("a", async (families, ancestors) => {
      seen.push([...families, ...ancestors]);
      return rows.filter(
        (row) =>
          families.includes(row.subject_family_id ?? "") ||
          families.includes(row.object_family_id ?? "") ||
          ancestors.includes(row.subject_ancestor_id ?? "") ||
          ancestors.includes(row.object_ancestor_id ?? ""),
      );
    });
    expect(neighborhood.claims.map((row) => row.id)).toEqual(["1", "2", "3", "4"]);
    expect(neighborhood.familyIds.sort()).toEqual(["a", "b", "c"]);
    expect(neighborhood.ancestorIds.sort()).toEqual(["x", "y"]);
    expect(seen.some((batch) => batch.includes("d"))).toBe(false);
  });
});
