import { describe, expect, it } from "vitest";
import { placeDecision, readPendingClaim, samePlace } from "@/lib/mark-claim";

describe("claim place", () => {
  it("treats the same city as one place regardless of case and ё", () => {
    expect(samePlace("Египет", "египет")).toBe(true);
    expect(samePlace(" Орёл ", "орел")).toBe(true);
    expect(samePlace("Барселона", "Мадрид")).toBe(false);
    expect(samePlace("Приневи", "Принеу")).toBe(true);
    expect(samePlace(null, "")).toBe(true);
  });

  it("reads a saved claim and ignores a broken one", () => {
    expect(readPendingClaim(JSON.stringify({ familyName: "Суановы", country: "Египет", city: "" }))).toEqual({
      familyName: "Суановы",
      country: "Египет",
      city: "",
    });
    expect(readPendingClaim("{")).toBeNull();
    expect(readPendingClaim(JSON.stringify({ country: "Египет" }))).toBeNull();
  });

  it("binds one handwritten mark and asks when someone else added it", () => {
    expect(placeDecision([])).toBe("create");
    expect(placeDecision([{ submittedBy: null }])).toBe("bind");
    expect(placeDecision([{ submittedBy: "account" }])).toBe("ask");
    expect(placeDecision([{ submittedBy: null }, { submittedBy: null }])).toBe("ask");
  });
});
