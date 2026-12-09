import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTRO_SEEN_KEY, introAllowed, waveBands } from "@/components/ironkarta/map-intro";

const motion = (reduce: boolean) => vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: reduce && query.includes("reduce"), media: query }) as MediaQueryList);

let store: Record<string, string> = {};
const storage = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => void (store[key] = value),
};
beforeEach(() => {
  store = {};
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
});
afterEach(() => vi.restoreAllMocks());

describe("map intro", () => {
  it("plays on every visit, including after the first one", () => {
    motion(false);
    expect(introAllowed(false)).toBe(true);
    window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    expect(introAllowed(false)).toBe(true);
  });

  it("never plays with reduced motion", () => {
    motion(true);
    expect(introAllowed(true)).toBe(false);
    expect(introAllowed(false)).toBe(false);
  });

  it("orders the wave by distance from Vladikavkaz", () => {
    const bands = waveBands([
      { longitude: 44.68, latitude: 43.02 }, // Владикавказ
      { longitude: 2.17, latitude: 41.38 }, // Барселона
      { longitude: 37.62, latitude: 55.75 }, // Москва
      { longitude: -87.63, latitude: 41.88 }, // Чикаго
    ]);
    expect(bands[0]).toBe(0);
    expect(bands[2]).toBeLessThan(bands[1]!);
    expect(bands[1]).toBeLessThan(bands[3]!);
    expect(bands[3]).toBe(15);
  });
});
