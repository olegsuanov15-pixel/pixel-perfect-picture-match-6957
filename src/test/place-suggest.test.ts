import { describe, expect, it } from "vitest";
import { samePlace } from "@/lib/mark-claim";
import { canonicalCity, canonicalCountry, suggestCities, suggestCountries } from "@/lib/place-suggest";

describe("place suggestions", () => {
  it("shows the map spelling when the village is typed another way", () => {
    expect(suggestCities("Южная Осетия", "Прине")).toContain("Принеу");
    expect(suggestCities("Южная Осетия", "Приневи")).toEqual(["Принеу"]);
    expect(canonicalCity("Южная Осетия", "Приневи")).toBe("Принеу");
    expect(samePlace("Приневи", "Принеу")).toBe(true);
  });

  it("matches Russian and Ossetian names of the same place", () => {
    expect(suggestCities("Южная Осетия", "Цхинвали")).toContain("Цхинвал");
    expect(suggestCities("Россия", "Дзæуджыхъæу")).toContain("Владикавказ");
    expect(canonicalCity("Россия", "Дзæуджыхъæу")).toBe("Владикавказ");
  });

  it("keeps city suggestions inside the chosen country", () => {
    expect(suggestCities("Испания", "Барс")).toContain("Барселона");
    expect(suggestCities("Россия", "Барс")).not.toContain("Барселона");
    expect(suggestCountries("Южн")).toContain("Южная Осетия");
    expect(canonicalCountry("Южная Оссетия")).toBe("Южная Осетия");
    expect(samePlace("США", "Соединенные Штаты Америки")).toBe(true);
  });
});
