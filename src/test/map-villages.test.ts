import { describe, expect, it } from "vitest";
import { distanceKm, groupVillages, sameSpot, villageEntries, type VillageEntry } from "@/lib/map-villages";

const fam = (name: string, slug = name) => ({ id: slug, name, slug });
const at = (name: string, latitude: number, longitude: number, family: string): VillageEntry => ({
  name,
  latitude,
  longitude,
  family: fam(family),
});

describe("одно село = одна точка", () => {
  it("записи одного названия в пределах 1 км сливаются, фамилии без повторов и по алфавиту", () => {
    const villages = groupVillages([
      at("Холст", 42.82836, 44.1497, "Теховы"),
      at("Холст", 42.82836, 44.1497, "Дзгоевы"),
      at("холст", 42.8312, 44.1497, "Джимиевы"), // ~300 м, регистр не важен
      at("Холст", 42.82836, 44.1497, "Дзгоевы"),
    ]);
    expect(villages).toHaveLength(1);
    expect(villages[0]!.name).toBe("Холст");
    expect(villages[0]!.families.map((f) => f.name)).toEqual(["Джимиевы", "Дзгоевы", "Теховы"]);
  });

  it("одно название дальше 1 км: разные сёла", () => {
    const villages = groupVillages([at("Сба", 42.6, 44.3, "А"), at("Сба", 42.7, 44.3, "Б")]);
    expect(villages).toHaveLength(2);
    expect(new Set(villages.map((v) => v.id)).size).toBe(2);
  });

  it("Верхний, Нижний и Стыр — другие сёла, даже в одной точке", () => {
    const villages = groupVillages([
      at("Мизур", 42.85068, 44.05513, "Таболовы"),
      at("Стыр Мизур", 42.85068, 44.05513, "Бутаевы"),
      at("Верхний Мизур", 42.86571, 44.07879, "Зангиевы"),
    ]);
    expect(villages.map((v) => v.name)).toEqual(["Верхний Мизур", "Мизур", "Стыр Мизур"]);
  });

  it("считает расстояние в километрах", () => {
    expect(
      distanceKm({ latitude: 42.8, longitude: 44.1 }, { latitude: 42.809, longitude: 44.1 }),
    ).toBeCloseTo(1, 1);
  });
});

describe("подписи сёл", () => {
  const families = [fam("Кадзаевы"), fam("Суановы"), fam("Хубаевы"), fam("Бесаевы")];

  it("в названии нет скобок и переселения после «→»", () => {
    const { entries } = villageEntries(families, [
      {
        family_id: "Кадзаевы",
        home_villages: ["Луар (Алагирское ущелье) → Тли"],
        region: "Алагирское ущелье",
      },
      {
        family_id: "Бесаевы",
        home_villages: ["Луар"],
        region: "Алагирское ущелье; Дигорское ущелье",
      },
    ]);
    expect(entries.map((e) => e.name)).toEqual(["Луар", "Луар"]);
    const villages = groupVillages(entries);
    expect(villages).toHaveLength(1);
    expect(villages[0]!.name).toBe("Луар");
    expect(villages[0]!.families.map((f) => f.name)).toEqual(["Бесаевы", "Кадзаевы"]);
  });

  it("пояснение после тире в подпись не идёт", () => {
    const { entries } = villageEntries(families, [
      {
        family_id: "Суановы",
        home_villages: ["Тли (Мамисонское ущелье) — где жили Суановы"],
        region: "Туальское общество",
      },
    ]);
    expect(entries.every((e) => !/[()—→]/.test(e.name))).toBe(true);
  });

  it("«Унал» без уточнения: одна точка между Верхним и Нижним с подписью, а не выбор одного из них", () => {
    const { entries } = villageEntries(families, [
      { family_id: "Хубаевы", home_villages: ["Унал"], region: "Алагирское ущелье" },
      { family_id: "Суановы", home_villages: ["Унал"], region: "Алагирское ущелье" },
      { family_id: "Кадзаевы", home_villages: ["Нижний Унал"], region: "Алагирское ущелье" },
      { family_id: "Бесаевы", home_villages: ["Верхний Унал"], region: "Алагирское ущелье" },
    ]);
    const villages = groupVillages(entries);
    expect(villages.map((v) => v.name)).toEqual(["Верхний Унал", "Нижний Унал", "Унал"]);
    const unal = villages.find((v) => v.name === "Унал")!;
    expect(unal.note).toBe("Верхний или Нижний, по источнику не ясно");
    expect(unal.families.map((f) => f.name)).toEqual(["Суановы", "Хубаевы"]);
    const upper = villages.find((v) => v.name === "Верхний Унал")!;
    const lower = villages.find((v) => v.name === "Нижний Унал")!;
    expect(upper.note).toBeUndefined();
    expect(lower.note).toBeUndefined();
    // Посередине: до обоих сёл одинаково, и это не точка ни одного из них.
    expect(distanceKm(unal, upper)).toBeCloseTo(distanceKm(unal, lower), 1);
    expect(distanceKm(unal, lower)).toBeGreaterThan(0.5);
  });
});

describe("пометки и сёла в одной точке", () => {
  const families = [fam("Хубаевы"), fam("Саламовы"), fam("Бутаевы"), fam("Таболовы"), fam("Зангиевы"), fam("Марзоевы")];

  it("пометка источника к селу у фамилии идёт в карточку села", () => {
    const { entries } = villageEntries(families, [
      {
        family_id: "Хубаевы",
        home_villages: ["Унал", "Гнух"],
        region: "Алагирское ущелье",
        home_village_sources: [{ village: "Унал", url: "https://search.rsl.ru/ru/record/01005418931", source: "Гутнов", note: "Гутнов предполагает Верхний Унал, с. 469" }],
      },
      { family_id: "Саламовы", home_villages: ["Унал"], region: "Алагирское ущелье" },
    ]);
    const unal = groupVillages(entries).find((v) => v.name === "Унал")!;
    expect(unal.familyNotes).toEqual({ Хубаевы: "Гутнов предполагает Верхний Унал, с. 469" });
    expect(unal.families.map((f) => f.name)).toEqual(["Саламовы", "Хубаевы"]);
  });

  it("Стыр Мизур — это Верхний Мизур (объект 116): одна точка, у фамилии пометка «в источнике: Стыр Мизур»", () => {
    const { entries } = villageEntries(families, [
      { family_id: "Бутаевы", home_villages: ["Стыр Мизур", "Луар"], region: "Алагирское ущелье" },
      { family_id: "Зангиевы", home_villages: ["Верхний Мизур"], region: "Алагирское ущелье" },
    ]);
    const villages = groupVillages(entries);
    expect(villages.map((v) => v.name)).toEqual(["Верхний Мизур", "Луар"]);
    const upper = villages[0]!;
    expect(upper.families.map((f) => f.name)).toEqual(["Бутаевы", "Зангиевы"]);
    expect(upper.familyNotes).toEqual({ Бутаевы: "в источнике: Стыр Мизур" });
    expect(upper.approx).toBeUndefined();
    expect([upper.latitude, upper.longitude]).toEqual([42.865794, 44.080831]);
  });

  it("«Мизур» без уточнения: точка между Верхним Мизуром и посёлком; «Верхний и Нижний Мизур» — в обеих точках", () => {
    const { entries } = villageEntries(families, [
      { family_id: "Марзоевы", home_villages: ["Мизур"], region: "Алагирское ущелье" },
      { family_id: "Таболовы", home_villages: ["Верхний и Нижний Мизур", "Суларта"], region: "Алагирское ущелье" },
    ]);
    const villages = groupVillages(entries);
    const mizur = villages.find((v) => v.name === "Мизур")!;
    expect(mizur.note).toBe("Верхний Мизур или нынешний посёлок, по источнику не ясно");
    expect(mizur.families.map((f) => f.name)).toEqual(["Марзоевы"]);
    expect(villages.find((v) => v.name === "Верхний Мизур")!.families.map((f) => f.name)).toEqual(["Таболовы"]);
    expect(villages.find((v) => v.name === "Нижний Мизур")!.families.map((f) => f.name)).toEqual(["Таболовы"]);
    expect(sameSpot(villages, mizur)).toEqual([]);
  });
});
