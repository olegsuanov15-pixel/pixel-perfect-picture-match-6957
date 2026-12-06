import { describe, expect, it } from "vitest";
import { countryArcs } from "@/components/ironkarta/map-intro";

const at = (country: string, latitude: number, longitude: number) => ({ country, latitude, longitude });

describe("intro arcs by country", () => {
  const points = [
    at("Испания", 41, 2),
    at("Испания", 40, 0),
    ...Array.from({ length: 5 }, () => at("Германия", 52, 13)),
    at("Колумбия", 4.7, -74),
    at("Россия", 55.75, 37.6),
    at("Россия", 43.02, 44.68),
    at("Южная Осетия", 42.2, 43.97),
  ];
  const { arcs, home } = countryArcs(points);

  it("draws one arc per country abroad, ending at the mean of its marks", () => {
    expect(arcs.map((item) => item.name)).toEqual(["Германия", "Испания", "Колумбия"]);
    expect(arcs[1]).toMatchObject({ count: 2, latitude: 40.5, longitude: 1 });
  });

  it("keeps Russia and South Ossetia without arcs, as labels only", () => {
    expect(home.map((item) => [item.name, item.count])).toEqual([
      ["Россия", 2],
      ["Южная Осетия", 1],
    ]);
  });

  it("scales width 1.5–5 px and labels only countries with at least 5 marks", () => {
    expect(arcs[0]!.width).toBeCloseTo(5);
    expect(arcs[2]!.width).toBeCloseTo(1.5);
    expect(arcs.filter((item) => item.label).map((item) => item.name)).toEqual(["Германия"]);
  });
});

describe("country labels fit", () => {
  it("keeps pinned labels, then the largest countries that do not overlap or leave the screen", async () => {
    const { fitLabels } = await import("@/components/ironkarta/map-arcs");
    const view = { width: 400, height: 300 };
    const kept = fitLabels(
      [
        { name: "Италия", count: 56, width: 80, x: 210, y: 100 },
        { name: "Испания", count: 142, width: 90, x: 180, y: 110 },
        { name: "Россия", count: 55, width: 80, x: 300, y: 60, pinned: true },
        { name: "США", count: 325, width: 60, x: 10, y: 100 },
        { name: "Греция", count: 43, width: 80, x: 300, y: 70 },
      ],
      view,
    ).map((item) => item.name);
    expect(kept).toEqual(["Россия", "Испания"]);
  });
});
