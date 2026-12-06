import { describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
// Только то, что нужно правилам кластера: проекция Меркатора как в MapLibre.
const maplibre = {
  MercatorCoordinate: {
    fromLngLat: ([lng, lat]: [number, number]) => ({
      x: (180 + lng) / 360,
      y: (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360,
    }),
  },
} as never;
const { clusterOpensAsList, clusterEntries, clusterTitle } = await import("@/components/ironkarta/world-map");

const point = (id: string, family: string, slug: string, lat: number, lng: number, city = "Барселона") => ({ id, family, slug, country: "Испания", city, latitude: lat, longitude: lng });
const barcelona = [
  point("1", "Цаллаговы", "tsallagovy", 41.3826, 2.1771),
  point("2", "Абаевы", "abaevy", 41.3826, 2.1771),
  point("3", "Абаевы", "abaevy", 41.3826, 2.1771),
  point("4", "Бесоловы", "besolovy", 41.3826, 2.1771),
];

describe("cluster on the map", () => {
  it("opens points in one place as a list at any zoom", () => {
    expect(clusterOpensAsList(maplibre, barcelona, 3, 22)).toBe(true);
  });

  it("zooms in when the points split up closer in", () => {
    const near = [point("a", "Абаевы", "abaevy", 41.3826, 2.1771), point("b", "Бесоловы", "besolovy", 41.4494, 2.2483, "Бадалона")];
    expect(clusterOpensAsList(maplibre, near, 6, 22)).toBe(false);
    expect(clusterOpensAsList(maplibre, near, 15, 22)).toBe(true);
  });

  it("lists surnames alphabetically with repeats merged and links to their pages", () => {
    expect(clusterEntries(barcelona)).toEqual([
      { name: "Абаевы", href: "/surname/abaevy", count: 2 },
      { name: "Бесоловы", href: "/surname/besolovy", count: 1 },
      { name: "Цаллаговы", href: "/surname/tsallagovy", count: 1 },
    ]);
    expect(clusterTitle(barcelona)).toBe("Барселона · 4 отметки");
    expect(clusterTitle([...barcelona, point("5", "Абаевы", "abaevy", 41.45, 2.25, "Бадалона")])).toBe("5 отметок");
  });

  it("names a cluster of villages as settlements, not marks", () => {
    const village = (id: string, abandoned = false) =>
      ({ ...point(id, "Тли", "tli", 42.6, 43.9, "Тли"), id: `village:${id}`, ...(abandoned ? { abandoned: true } : {}) }) as never;
    expect(clusterTitle([village("a"), village("b"), village("c", true)])).toBe("Тли · 3 селения");
    expect(clusterTitle([village("a", true), village("b", true)])).toBe("Тли · 2 покинутых села");
  });
});

describe("village pulse", () => {
  it("grows the ring about 2.8× and fades it out over the cycle, with per-point phases", async () => {
    const { pulseBucket, pulseFrame } = await import("@/components/ironkarta/village-pulse");
    const start = pulseFrame(0, 0);
    const end = pulseFrame(3199, 0);
    expect(end.radius / start.radius).toBeGreaterThan(2.7);
    expect(end.stroke).toBeLessThan(0.01);
    expect(start.stroke).toBe(1);
    expect(pulseBucket("village:a")).toBe(pulseBucket("village:a"));
    const buckets = new Set(Array.from({ length: 50 }, (_, i) => pulseBucket(`village:${i}`)));
    expect(buckets.size).toBeGreaterThan(5);
  });
});

describe("кластер сёл", () => {
  it("каждое село один раз и с числом фамилий", () => {
    const village = (id: string, name: string, families: string[]) =>
      ({
        ...point(id, name, "", 42.85, 44.05, name),
        id: `village:${id}`,
        families: families.map((n) => ({ name: n, slug: n })),
      }) as never;
    const group = [
      village("mizur", "Мизур", ["Таболовы", "Марзоевы", "Бекмурзовы"]),
      village("styr-mizur", "Стыр Мизур", ["Бутаевы"]),
    ];
    expect(clusterEntries(group).map((e) => `${e.name} · ${e.sub}`)).toEqual([
      "Мизур · 3 фамилии",
      "Стыр Мизур · 1 фамилия",
    ]);
    expect(clusterEntries(group).every((e) => e.point && !e.href)).toBe(true);
  });
});
