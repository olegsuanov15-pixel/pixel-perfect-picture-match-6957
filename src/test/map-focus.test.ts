import { describe, expect, it } from "vitest";
import { OSSETIA_CENTER, marksFocus } from "@/lib/map-geo";

const inside = (focus: ReturnType<typeof marksFocus>, latitude: number, longitude: number) =>
  Math.abs(latitude - focus.latitude) <= focus.spanLat / 2 && Math.abs(longitude - focus.longitude) <= focus.spanLon / 2;

describe("marksFocus", () => {
  it("frames the Caucasus when there are no marks", () => {
    const focus = marksFocus([]);
    expect(focus.latitude).toBe(OSSETIA_CENTER.latitude);
    expect(focus.longitude).toBe(OSSETIA_CENTER.longitude);
    expect(focus.spanLon).toBeGreaterThanOrEqual(14);
  });

  it("keeps Ossetia and every diaspora mark in frame with a margin", () => {
    const focus = marksFocus([
      { latitude: 42.5, longitude: 1.5 },
      { latitude: 55.75, longitude: 37.6 },
      { latitude: null, longitude: null },
    ]);
    expect(inside(focus, 42.5, 1.5)).toBe(true);
    expect(inside(focus, 55.75, 37.6)).toBe(true);
    expect(inside(focus, OSSETIA_CENTER.latitude, OSSETIA_CENTER.longitude)).toBe(true);
    expect(focus.longitude + focus.spanLon / 2 - OSSETIA_CENTER.longitude).toBeGreaterThan(focus.spanLon * 0.15);
  });
});
