import { describe, expect, it } from "vitest";
import { focusScale, pathBounds, project } from "@/lib/map-geo";
import disputed from "@/data/disputed.json";
import { inAbkhazia, placeFocus } from "@/data/village-places";

describe("map framing", () => {
  it("projects Tli into the Caucasus, not across the whole world", () => {
    const point = project(42.6658, 43.8919);
    expect(point.x).toBeGreaterThan(600);
    expect(point.x).toBeLessThan(640);
    expect(point.y).toBeGreaterThan(140);
    expect(point.y).toBeLessThan(160);
  });

  it("gives Abkhazia and South Ossetia their own clickable outlines", () => {
    const abkhazia = pathBounds(disputed.find((region) => region.name === "Абхазия")?.path ?? "");
    const south = pathBounds(disputed.find((region) => region.name === "Южная Осетия")?.path ?? "");
    expect(abkhazia?.longitude).toBeLessThan(42);
    expect(south?.longitude).toBeGreaterThan(43);
    expect(abkhazia?.spanLon).toBeLessThan(4);
    expect(south?.spanLat).toBeLessThan(2);
  });

  it("keeps Sukhum inside Abkhazia and Vladikavkaz outside it", () => {
    expect(inAbkhazia(43.0016, 41.0232)).toBe(true);
    expect(inAbkhazia(43.0367, 44.6678)).toBe(false);
  });

  it("zooms a settlement much closer than the whole Caucasus", () => {
    const view = { width: 800, height: 700, layerWidth: 1400, layerHeight: 700 };
    const caucasus = focusScale({ latitude: 43, longitude: 43, spanLat: 2.55, spanLon: 6.3 }, view.width, view.height, view.layerWidth, view.layerHeight);
    const village = focusScale(placeFocus(42.67, 43.89), view.width, view.height, view.layerWidth, view.layerHeight);
    expect(village).toBeGreaterThan(caucasus * 3);
  });
});
