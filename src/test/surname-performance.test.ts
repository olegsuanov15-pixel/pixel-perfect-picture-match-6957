import { describe, expect, it } from "vitest";
import { collectLineageNeighborhood, indexPublicClaims } from "@/lib/lineage-bundle";
import type { LineageClaim } from "@/lib/lineage";
import { buildSurnameContext } from "@/lib/surname-context";
import { collectVillages, villageByName } from "@/lib/villages";
import { familiesByKey } from "@/lib/monuments";

describe("public surname projection", () => {
  it("uses the same graph as scoped reads for cycles, isolated roots and overlapping IDs", async () => {
    const claim = (
      id: string,
      subject: string,
      object: string,
      ancestor: boolean,
    ): LineageClaim => ({
      id,
      subject_family_id: subject,
      subject_ancestor_id: null,
      object_family_id: ancestor ? null : object,
      object_ancestor_id: ancestor ? object : null,
      source_card_id: "card",
      relation: "branched_from",
      quote: "",
      page: null,
    });
    const rows = [
      claim("3", "a", "b", false),
      claim("1", "b", "a", false),
      claim("2", "c", "b", true),
      claim("4", "d", "b", true),
      claim("5", "e", "f", false),
    ];
    const indexed = indexPublicClaims(rows);
    for (const root of ["a", "b", "c", "d", "e", "f", "new"]) {
      const expected = await collectLineageNeighborhood(root, async (families, ancestors) =>
        rows.filter(
          (row) =>
            families.includes(row.subject_family_id!) ||
            families.includes(row.object_family_id!) ||
            ancestors.includes(row.object_ancestor_id!),
        ),
      );
      const actual = await indexed(root);
      expect(actual.claims).toEqual(expected.claims);
      expect(actual.familyIds.sort()).toEqual(expected.familyIds.sort());
      expect(actual.ancestorIds.sort()).toEqual(expected.ancestorIds.sort());
    }
  });

  it("keeps ambiguous village links and canonical alias ownership without shipping the catalogue", () => {
    const families = [
      { id: "1", name: "Суановы", slug: "suanovy", aliases: ["Кадзаевы", "Суанты"] },
      { id: "2", name: "Кадзаевы", slug: "kadzaevy", aliases: ["Суанты"] },
    ];
    const details = [
      {
        family_id: "1",
        home_villages: ["Хъæусар (Алагирское ущелье)"],
        region: "Алагирский район",
      },
      {
        family_id: "2",
        home_villages: ["Хъæусар (Кударское ущелье)", "Курт"],
        region: "Дзауский район",
      },
    ];
    const full = collectVillages(families, details);
    const page = buildSurnameContext(families, details)("1", [{ id: "1" }], ["Хъæусар"]);
    for (const region of ["Алагирское ущелье", "Кударское ущелье", ""]) {
      expect(villageByName(page.villageLinks, "Хъæусар", region)?.slug).toEqual(
        villageByName(full, "Хъæусар", region)?.slug,
      );
    }
    expect(page.monumentKeys).toEqual(
      [...familiesByKey(families)].filter(([, f]) => f.id === "1").map(([key]) => key),
    );
    expect(page.treePlaces.map((row) => row.slug)).toEqual(["suanovy"]);
    expect(JSON.stringify(page)).not.toContain("Курт");
    expect(page.homeLinks).toHaveLength(1);
  });
});
