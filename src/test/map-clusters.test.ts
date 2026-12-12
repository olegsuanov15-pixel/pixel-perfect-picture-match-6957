import { describe, expect, it } from "vitest";
import { clusterMapCities } from "@/lib/map-clusters";
import type { MarkRecord } from "@/lib/catalog-rules";

const families = [
  { id: "suan", name: "Суановы", slug: "suanovy", aliases: [] },
  { id: "kadz", name: "Кадзаевы", slug: "kadzaevy", aliases: [] },
];

function mark(patch: Partial<MarkRecord> & Pick<MarkRecord, "id" | "family_id">): MarkRecord {
  return {
    country: "Россия",
    city: "Владикавказ",
    latitude: 43.02,
    longitude: 44.68,
    status: "approved",
    consent_to_publish: true,
    ...patch,
  };
}

describe("City clusters", () => {
  it("draws one pin per city and keeps a direct message only for a single person", () => {
    const cities = clusterMapCities(
      [
        mark({ id: "one", family_id: "suan" }),
        mark({ id: "two", family_id: "suan", latitude: 43.04, longitude: 44.7 }),
        mark({ id: "three", family_id: "kadz", city: "Париж", country: "Франция", latitude: 48.85, longitude: 2.35 }),
        mark({ id: "hidden", family_id: "suan", status: "pending" }),
      ],
      families,
    );

    expect(cities.map((city) => [city.city, city.count])).toEqual([
      ["Владикавказ", 2],
      ["Париж", 1],
    ]);
    expect(cities[0]?.families).toEqual([
      { id: "suan", name: "Суановы", slug: "suanovy", count: 2, pointId: null },
    ]);
    expect(cities[1]?.families[0]?.pointId).toBe("three");
    expect(cities[0]?.latitude).toBeCloseTo(43.03);
  });
});
