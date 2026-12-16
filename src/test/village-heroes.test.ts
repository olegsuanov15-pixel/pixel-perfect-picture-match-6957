import { describe, expect, it } from "vitest";
import { HERO_VILLAGE_IDS, heroVillageId, villageHero } from "@/data/village-heroes";
import SHAPKI from "@/data/sela-shapki.json";
import type { VillageRecord } from "@/lib/villages";

const page = (name: string, region: string, slug = name.toLowerCase(), title = name): VillageRecord => ({
  slug, name, title, region, families: [], raws: [name], legacy: [],
});
const ARKHON = "36ae618e-1208-41e9-9abe-30f6d9c31a4e";
const DAGOM = "9e76e118-9ef9-4796-b00e-54f0f39dfdbd";
const ANDIATYKAU = "445a4d6a-3b30-4bb9-867f-c304bccb82d0";

describe("заставки сёл по id из villages", () => {
  it("у каждого id заставки есть название, написания и координаты (scripts/sela/shapki.py)", () => {
    const villages = (SHAPKI as { villages: Record<string, unknown> }).villages;
    for (const id of HERO_VILLAGE_IDS) expect(villages[id], id).toBeTruthy();
  });

  it("адрес страницы не важен: другой адрес того же села находит ту же заставку", () => {
    expect(heroVillageId(page("Архон", "Архонское ущелье, Алагирское общество"))).toBe(ARKHON);
    expect(heroVillageId(page("Архон", "Архонское ущелье, Алагирское общество", "архон-алагирское-ущелье"))).toBe(ARKHON);
  });

  it("любое написание из village_aliases: Андиатикау = Андиатыкау, Дагож = Дагом", () => {
    expect(heroVillageId(page("Андиатыкау", "Куртатинское ущелье"))).toBe(ANDIATYKAU);
    expect(heroVillageId(page("Андиатикау", "Куртатинское ущелье"))).toBe(ANDIATYKAU);
    expect(heroVillageId(page("Дагож", "Алагирское общество"))).toBe(DAGOM);
  });

  it("тёзка в другом ущелье чужую заставку не получает", () => {
    const pages = [
      page("Дагом", "Алагирское общество", "дагом-алагирское-общество", "Дагом (Алагирское общество)"),
      page("Дагом", "Трусовское ущелье", "дагом-трусовское-ущелье", "Дагом (Трусовское ущелье)"),
      page("Дагом", "Дигорское ущелье", "дагом-дигорское-ущелье", "Дагом (Дигорское ущелье)"),
    ];
    expect(pages.map((p) => heroVillageId(p, pages))).toEqual([DAGOM, null, null]);
  });

  it("село без заставки: общая панорама", () => {
    expect(villageHero(page("Цмити", "Куртатинское ущелье"))).toBeNull();
  });
});
