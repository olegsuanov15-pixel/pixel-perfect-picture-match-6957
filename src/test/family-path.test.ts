import { describe, expect, it } from "vitest";
import { familyPath, villageLabel, VLADIKAVKAZ } from "@/lib/family-path";
import { arcGroups, arcsBounds, greatCircle } from "@/components/ironkarta/map-arcs";

const mark = (country: string, city: string | null, latitude: number, longitude: number) => ({ country, city, latitude, longitude });

describe("family path", () => {
  it("cleans village notes", () => {
    expect(villageLabel("Тли (Мамисонское ущелье) — где жили Суановы")).toBe("Тли");
    expect(villageLabel("Ксурт — село четырёх братьев-предков")).toBe("Ксурт");
    expect(villageLabel("Стур-Дигора")).toBe("Стур-Дигора");
  });

  it("starts from the first located village and counts unique places", () => {
    const path = familyPath({ name: "Суановы", slug: "suanovy" }, ["Ксурт — село", "Тли (Мамисонское ущелье)"], [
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
});
