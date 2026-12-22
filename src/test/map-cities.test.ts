import { describe, expect, it } from "vitest";
import { citiesFromFamilyRows, groupMapCities, markCountsByFamily } from "@/lib/map-cities";
import type { MarkRecord } from "@/lib/catalog-rules";

const families = new Map([
  ["suan", { id: "suan", name: "Суановы", slug: "suanovy" }],
  ["aba", { id: "aba", name: "Абаевы", slug: "abaevy" }],
]);
const familyOf = (id: string) => families.get(id);

const mark = (patch: Partial<MarkRecord> & Pick<MarkRecord, "id" | "family_id">): MarkRecord => ({
  country: "Испания",
  city: "Барселона",
  latitude: 41.38,
  longitude: 2.17,
  status: "approved",
  consent_to_publish: true,
  ...patch,
});

describe("city marks", () => {
  it("keeps a lone mark addressable and counts several people in one city", () => {
    const cities = groupMapCities(
      [
        mark({ id: "one", family_id: "suan" }),
        mark({ id: "two", family_id: "suan", country: "Россия", city: "Москва", latitude: 55.75, longitude: 37.62 }),
        mark({ id: "three", family_id: "aba", country: "Россия", city: "Москва", latitude: 55.76, longitude: 37.63 }),
        mark({ id: "hidden", family_id: "suan", status: "pending" }),
      ],
      familyOf,
    );
    expect(cities.map((city) => [city.id, city.count, city.families.map((family) => family.name)])).toEqual([
      ["city:%D0%A0%D0%BE%D1%81%D1%81%D0%B8%D1%8F:%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0", 2, ["Абаевы", "Суановы"]],
      ["one", 1, ["Суановы"]],
    ]);
    expect(cities[0]?.latitude).toBeCloseTo(55.755);
    expect(cities[1]?.families[0]?.pointId).toBe("one");
    expect(cities[0]?.families.find((family) => family.id === "suan")?.pointId).toBe("two");
    expect(cities[0]?.families.find((family) => family.id === "aba")?.pointId).toBe("three");
  });

  it("drops the write target when one family has two marks in the city", () => {
    const [city] = groupMapCities(
      [mark({ id: "a", family_id: "suan" }), mark({ id: "b", family_id: "suan" })],
      familyOf,
    );
    expect(city?.count).toBe(2);
    expect(city?.families[0]?.pointId).toBeUndefined();
  });

  it("builds the same city from database rows", () => {
    const [city] = citiesFromFamilyRows(
      [
        {
          country: "Россия",
          city: "Москва",
          family_id: "aba",
          mark_count: 1,
          point_id: "three",
          latitude: 55.755,
          longitude: 37.625,
          city_mark_count: 2,
          city_point_id: null,
        },
        {
          country: "Россия",
          city: "Москва",
          family_id: "suan",
          mark_count: 1,
          point_id: "two",
          latitude: 55.755,
          longitude: 37.625,
          city_mark_count: 2,
          city_point_id: null,
        },
      ],
      familyOf,
    );
    expect(city?.id).toBe("city:%D0%A0%D0%BE%D1%81%D1%81%D0%B8%D1%8F:%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0");
    expect(city?.count).toBe(2);
    expect(city?.families.map((family) => family.pointId)).toEqual(["three", "two"]);
  });

  it("counts marks per family", () => {
    expect(
      markCountsByFamily([
        mark({ id: "a", family_id: "suan" }),
        mark({ id: "b", family_id: "suan" }),
        mark({ id: "c", family_id: "aba", status: "rejected" }),
      ]),
    ).toEqual([{ family_id: "suan", count: 2 }]);
  });
});
