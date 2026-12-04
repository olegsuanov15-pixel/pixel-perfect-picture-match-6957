import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTRO_SEEN_KEY, introAllowed, introProjection } from "@/components/ironkarta/map-intro";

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
  it("plays on the first visit only", () => {
    motion(false);
    expect(introAllowed(false)).toBe(true);
    window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    expect(introAllowed(false)).toBe(false);
  });

  it("replays with ?intro=1 but never with reduced motion", () => {
    motion(false);
    window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    expect(introAllowed(true)).toBe(true);
    vi.restoreAllMocks();
    motion(true);
    expect(introAllowed(true)).toBe(false);
  });

  it("stays off when localStorage throws", () => {
    motion(false);
    vi.spyOn(storage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(introAllowed(false)).toBe(false);
  });

  it("is flat exactly at the final zoom and a globe at the start and at Vladikavkaz", () => {
    expect(introProjection(1440).type).toEqual(["interpolate", ["linear"], ["zoom"], 1.7, "vertical-perspective", 3, "mercator", 5.5, "vertical-perspective"]);
    expect(introProjection(390).type[5]).toBe(2.5);
  });
});
