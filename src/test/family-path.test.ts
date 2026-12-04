import { describe, expect, it } from "vitest";
import { familyPath, VLADIKAVKAZ } from "@/lib/family-path";
import { homePlaces, splitHomeVillages, villageCenter } from "@/data/village-places";
import { arcGroups, arcsBounds, greatCircle } from "@/components/ironkarta/map-arcs";

const mark = (country: string, city: string | null, latitude: number, longitude: number) => ({ country, city, latitude, longitude });

describe("family path", () => {
  it("splits village records and drops notes", () => {
    expect(splitHomeVillages("Тли (Мамисонское ущелье) — где жили Суановы").names).toEqual(["Тли"]);
    expect(splitHomeVillages("Ксурт — село четырёх братьев-предков").names).toEqual(["Ксурт"]);
    expect(splitHomeVillages("Стур-Дигора").names).toEqual(["Стур-Дигора"]);
    expect(splitHomeVillages("Брут, Даргавс, Хумалаг").names).toEqual(["Брут", "Даргавс", "Хумалаг"]);
    expect(splitHomeVillages("Луар (Алагирское ущелье) → Тли").names).toEqual(["Луар", "Тли"]);
    expect(splitHomeVillages("Верхний и Нижний Сба").names).toEqual(["Верхний Сба", "Нижний Сба"]);
    expect(splitHomeVillages("Дагом и Цамад").names).toEqual(["Дагом", "Цамад"]);
  });

  it("picks a same-name village by the family's gorge", () => {
    expect(villageCenter("Дагом", "Алагирское ущелье")).not.toBeNull();
    expect(villageCenter("Дагом", "Трусовское ущелье")).toBeNull();
    expect(villageCenter("Джимара", "")).toBeNull();
    expect(villageCenter("Джимара", "Трусовское ущелье")?.latitude).toBeCloseTo(42.6393, 3);
    expect(villageCenter("Абана (Тырсыгом)")?.longitude).toBeCloseTo(44.38887, 3);
    expect(villageCenter("Кола и Цамад (Южная Осетия)", "Урсдонское ущелье")?.latitude).toBeCloseTo(42.47301, 3);
    expect(homePlaces("Кола и Цамад (Южная Осетия)", "Урсдонское ущелье")[1]?.center?.latitude).toBeCloseTo(42.45667, 3);
    expect(homePlaces("Верхний Фаснал (ранее Дагом)", "Дигорское ущелье")[0]?.approx).toBe(true);
    expect(villageCenter("Мамисон")).toBeNull();
  });

  it("starts from the first located village and counts unique places", () => {
    const path = familyPath({ name: "Суановы", slug: "suanovy" }, { home_villages: ["Ксурт — село", "Тли (Мамисонское ущелье)"] }, [
      mark("Испания", "Барселона", 41.38, 2.17),
      mark("Испания", "Барселона", 41.38, 2.17),
      mark("Франция", "Париж", 48.85, 2.35),
    ]);
    expect(path.villages.map((village) => village.name)).toEqual(["Ксурт", "Тли"]);
    expect(path.fromVladikavkaz).toBe(false);
    expect(path.origins).toHaveLength(1);
    expect(path.destinations).toHaveLength(2);
    expect([path.cities, path.countries]).toEqual([2, 2]);
  });

  it("falls back to Vladikavkaz without a village", () => {
    const path = familyPath({ name: "Х", slug: "x" }, null, [mark("Россия", "Москва", 55.75, 37.62)]);
    expect(path.villages).toEqual([]);
    expect(path.origin).toEqual(VLADIKAVKAZ);
    expect(path.fromVladikavkaz).toBe(true);
  });

  it("draws great circles without a jump across 180°", () => {
    const line = greatCircle({ latitude: 43, longitude: 44.7 }, { latitude: 34.05, longitude: -118.24 });
    for (let index = 1; index < line.length; index++) expect(Math.abs(line[index]![0] - line[index - 1]![0])).toBeLessThan(30);
    // Путь в Лос-Анджелес идёт через север, выше обеих точек.
    expect(Math.max(...line.map((point) => point[1]))).toBeGreaterThan(60);
    const [[west], [east]] = arcsBounds([line], { latitude: 43, longitude: 44.7 });
    expect(east - west).toBeLessThan(360);
  });

  it("splits arcs into ordered groups", () => {
    expect(arcGroups(5, 2)).toEqual([0, 0, 0, 1, 1]);
    expect(arcGroups(3, 12)).toEqual([0, 1, 2]);
  });

  it("finds villages taken from lostosetia.ru only in the family's gorge", () => {
    const at = (raw: string, region: string) => homePlaces(raw, region).map((place) => place.center && [place.name, place.center.latitude]);
    expect(at("Абайтикау (Зака)", "Закинское ущелье; Сбийское ущелье (Южная Осетия)")).toEqual([["Абайтикау", 42.664363]]);
    expect(at("Андиатыкау (Хилак)", "Куртатинское ущелье")).toEqual([["Андиатыкау", 42.744581]]);
    expect(at("Джизи", "Куртатинское общество")).toEqual([["Джизи", 42.90235]]);
    expect(at("Джизи", "")).toEqual([null]);
    expect(at("Суларта", "Алагирское ущелье")).toEqual([["Суларта", 42.880192]]);
    expect(at("Тоборза", "Туальское общество · Нарское ущелье")).toEqual([["Тоборза", 42.69798]]);
    expect(at("Урсдон", "Урсдонское ущелье; Цейское ущелье")).toEqual([["Урсдон", 42.87243]]);
  });
});
