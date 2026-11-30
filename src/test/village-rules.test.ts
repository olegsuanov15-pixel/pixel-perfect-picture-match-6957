import { describe, expect, it } from "vitest";
import { collectVillages, findVillage, villageByName } from "@/lib/villages";

const families = [
  { id: "1", name: "Суановы", slug: "suanovy" },
  { id: "2", name: "Кадзаевы", slug: "kadzaevy" },
];

describe("collectVillages", () => {
  it("groups families of one settlement and keeps a second place with the same name apart", () => {
    const villages = collectVillages(families, [
      { family_id: "1", home_villages: ["Тли", "Курт"], region: "Алагирский район" },
      { family_id: "2", home_villages: ["Тли"], region: "Алагирский район" },
      { family_id: "2", home_villages: ["Тли"], region: "Дзауский район" },
    ]);
    const alagir = villages.find((village) => village.name === "Тли" && village.region === "Алагирский район");
    const dzau = villages.find((village) => village.region === "Дзауский район");
    expect(alagir?.families.map((family) => family.name)).toEqual(["Суановы", "Кадзаевы"]);
    expect(alagir?.slug).not.toBe(dzau?.slug);
    expect(findVillage(villages, alagir?.slug ?? "")?.name).toBe("Тли");
    expect(villageByName(villages, "Курт", "Алагирский район")?.families).toHaveLength(1);
  });
});
