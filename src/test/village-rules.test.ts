import { describe, expect, it } from "vitest";
import { collectVillages, findVillage, movedVillage, villageByName } from "@/lib/villages";

const families = [
  { id: "1", name: "Суановы", slug: "suanovy" },
  { id: "2", name: "Кадзаевы", slug: "kadzaevy" },
];

describe("collectVillages", () => {
  it("groups families of one settlement and keeps a second place with the same name apart", () => {
    const villages = collectVillages(families, [
      { family_id: "1", home_villages: ["Хъæусар (Алагирское ущелье)", "Курт"], region: "Алагирский район" },
      { family_id: "2", home_villages: ["Хъæусар (Алагирское ущелье)"], region: "Алагирский район" },
      { family_id: "2", home_villages: ["Хъæусар (Кударское ущелье)"], region: "Дзауский район" },
    ]);
    const alagir = villages.find((village) => village.name === "Хъæусар" && village.region === "Алагирское ущелье");
    const dzau = villages.find((village) => village.region === "Кударское ущелье");
    expect(alagir?.families.map((family) => family.name)).toEqual(["Суановы", "Кадзаевы"]);
    expect(alagir?.slug).not.toBe(dzau?.slug);
    expect(findVillage(villages, alagir?.slug ?? "")?.name).toBe("Хъæусар");
    // Тёзки: в заголовке ущелье или район в скобках, в адресе тоже.
    expect(alagir?.title).toBe("Хъæусар (Алагирское ущелье)");
    expect(dzau?.title).toBe("Хъæусар (Кударское ущелье)");
    expect(villageByName(villages, "Курт", "Алагирский район")?.families).toHaveLength(1);
  });

  it("builds the address and title from the village name only and keeps the old address for a 301", () => {
    const villages = collectVillages(families, [
      { family_id: "1", home_villages: ["Тли (Мамисонское ущелье) — где жили Суановы"], region: "Мамисонское ущелье · Ксурт" },
      { family_id: "2", home_villages: ["Луар (Алагирское ущелье) → Тли"], region: "" },
    ]);
    const tli = villages.find((village) => village.name === "Тли");
    expect(tli?.title).toBe("Тли");
    expect(tli?.slug).toBe("тли");
    expect(tli?.region).toBe("Мамисонское ущелье");
    expect(tli?.families.map((family) => family.name)).toEqual(["Суановы", "Кадзаевы"]);
    expect(tli?.legacy).toContain("тли-мамисонское-ущелье-где-жили-суановы");
    expect(villages.find((village) => village.name === "Луар")?.legacy).toContain("луар-алагирское-ущелье-тли");
    expect(villages.every((village) => !village.title.includes("—"))).toBe(true);
    expect(movedVillage(villages, "тли-мамисонское-ущелье-где-жили-суановы")?.slug).toBe("тли");
  });
});

describe("homeLabel", () => {
  it("drops the explanation after a dash and keeps the gorge", async () => {
    const { homeLabel } = await import("@/lib/villages");
    expect(homeLabel("Тли (Мамисонское ущелье) — где жили Суановы")).toBe("Тли (Мамисонское ущелье)");
    expect(homeLabel("Ксурт — село четырёх братьев-предков")).toBe("Ксурт");
    expect(homeLabel("Верхний и Нижний Сба")).toBe("Верхний и Нижний Сба");
  });
  it("finds the page of a whole family record", () => {
    const villages = collectVillages(families, [{ family_id: "1", home_villages: ["Тли (Мамисонское ущелье) — где жили Суановы"], region: "" }]);
    expect(villageByName(villages, "Тли (Мамисонское ущелье) — где жили Суановы")?.slug).toBe("тли");
  });
});

describe("namesakes that are one village", () => {
  it("joins Tsagat Lamardon of the Dargavs basin with the Gizeldon one and moves the old addresses", async () => {
    const { movedVillage } = await import("@/lib/villages");
    const villages = collectVillages(families, [
      { family_id: "1", home_villages: ["Цагат Ламардон (Гизельдонское ущелье, Тагаурское общество)"], region: "Гизельдонское ущелье" },
      { family_id: "2", home_villages: ["Цагат Ламардон"], region: "Даргавское ущелье" },
    ]);
    const tsagat = villages.filter((village) => village.name === "Цагат Ламардон");
    expect(tsagat).toHaveLength(1);
    expect(tsagat[0]!.slug).toBe("цагат-ламардон");
    expect(tsagat[0]!.families).toHaveLength(2);
    expect(movedVillage(villages, "цагат-ламардон-даргавское-ущелье")?.slug).toBe("цагат-ламардон");
    expect(movedVillage(villages, "цагат-ламардон-гизельдонское-ущелье")?.slug).toBe("цагат-ламардон");
  });
});
