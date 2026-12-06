import { describe, expect, it } from "vitest";
import { countryArcs } from "@/components/ironkarta/map-intro";
import { countryLabel, countryStats } from "@/lib/map-countries";

const at = (country: string, latitude: number, longitude: number) => ({ country, latitude, longitude });

const points = [
  at("Испания", 41, 2),
  at("Испания", 40, 0),
  ...Array.from({ length: 5 }, () => at("Германия", 52, 13)),
  at("Колумбия", 4.7, -74),
  at("Россия", 55.75, 37.6),
  at("Россия", 43.02, 44.68),
  at("Южная Осетия", 42.2, 43.97),
  { country: "Франция", latitude: null, longitude: null },
];

describe("marks by country", () => {
  it("counts approved marks per country with their mean point and bounds", () => {
    const stats = countryStats(points);
    expect(stats.map((item) => [item.name, item.count])).toEqual([
      ["Германия", 5],
      ["Испания", 2],
      ["Россия", 2],
      ["Колумбия", 1],
      ["Южная Осетия", 1],
    ]);
    expect(stats[1]).toMatchObject({ latitude: 40.5, longitude: 1, bounds: [[0, 40], [2, 41]] });
  });

  it("names a country only from 5 marks, otherwise shows just the number", () => {
    expect(countryLabel({ name: "Германия", count: 5 })).toEqual({ name: "Германия", count: "5" });
    expect(countryLabel({ name: "Испания", count: 2 })).toEqual({ name: "", count: "2" });
  });
});

describe("intro arcs by country", () => {
  const arcs = countryArcs(points.filter((point): point is ReturnType<typeof at> => point.latitude !== null));

  it("draws one arc per country abroad, Russia and South Ossetia without arcs", () => {
    expect(arcs.map((item) => item.name)).toEqual(["Германия", "Испания", "Колумбия"]);
  });

  it("scales width 1.5–5 px and brightness by the number of marks", () => {
    expect(arcs[0]!.width).toBeCloseTo(5);
    expect(arcs[2]!.width).toBeCloseTo(1.5);
    expect(arcs[0]!.opacity).toBeGreaterThan(arcs[2]!.opacity);
  });
});
