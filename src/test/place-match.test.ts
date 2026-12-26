import { describe, expect, it, vi } from "vitest";
import places from "../../scripts/mesta/ossetia-places.json";
import { resolveCoordinates } from "@/lib/coordinate-resolution";
import { nominatimLookup } from "@/lib/nominatim";
import { findOssetiaPlace, fromRows, OSSETIA_VIEWBOX } from "@/lib/ossetia-places";
import { cleanCity, levenshtein, matchCountry, matchKey, suggestCityFix } from "@/lib/place-match";
import { suggestCities, suggestCountries } from "@/lib/place-suggest";

const reference = fromRows(places.map((p) => ({ ...p, latitude: p.lat, longitude: p.lon })));
const lookup = (country: string, city: string) => async () => {
  const found = findOssetiaPlace(reference, country, city);
  return found.status === "found" ? found.coords : null;
};

describe("страна: нечёткое сравнение со списком", () => {
  it("«Росссия» → Россия, уверенно (исправляется само)", () => {
    expect(matchCountry("Росссия")).toMatchObject({ kind: "confident", name: "Россия" });
    expect(matchCountry("Южная Оссетия")).toMatchObject({ name: "Южная Осетия" });
    expect(matchCountry("Германя")).toMatchObject({ kind: "confident", name: "Германия" });
  });
  it("регистр, ё и частые варианты: точное совпадение", () => {
    expect(matchCountry("россия")).toEqual({ kind: "exact", name: "Россия" });
    expect(matchCountry("Америка")).toEqual({ kind: "exact", name: "США" });
    expect(matchCountry("Англия")).toEqual({ kind: "exact", name: "Великобритания" });
    expect(matchCountry("Абхазия")).toEqual({ kind: "exact", name: "Абхазия" });
  });
  it("неуверенно не трогаем: страна с городом в одном поле, ничего похожего", () => {
    expect(matchCountry("Россия москва")).toEqual({
      kind: "unsure",
      candidates: ["Россия"],
      city: "москва",
    });
    expect(matchCountry("Осетия").kind).not.toMatch(/exact|confident/);
  });
  it("в подсказках Южная Осетия и Абхазия отдельными пунктами", () => {
    expect(suggestCountries("Южн")).toContain("Южная Осетия");
    expect(suggestCountries("Абх")).toEqual(["Абхазия"]);
  });
  it("ключ без повторов букв и расстояние Левенштейна", () => {
    expect(matchKey("Росссия")).toBe(matchKey("Россия"));
    expect(levenshtein("воадикавказ", "владикавказ")).toBe(1);
    expect(levenshtein("абвгд", "ежзик", 2)).toBe(3);
  });
});

describe("город: предложение исправления модератору", () => {
  it("«Воадикавказ» → предложение «Владикавказ»", () => {
    expect(suggestCityFix("Россия", "Воадикавказ")).toEqual({
      city: "Владикавказ",
      reason: "typo",
    });
  });
  it("лишние слова и несколько мест в строке", () => {
    expect(suggestCityFix("Южная Осетия", "пос. Дзау, Дзауский район, Южная Осетия")).toEqual({
      city: "Дзау",
      reason: "extra",
    });
    expect(suggestCityFix("Россия", "Моздок, Краснодар")).toEqual({
      city: "Моздок",
      reason: "several",
    });
    expect(cleanCity("г. Беслан")).toBe("Беслан");
  });
  it("город из справочника не трогаем", () => {
    expect(suggestCityFix("Южная Осетия", "Цхинвали")).toBeNull();
    expect(suggestCityFix("Россия", "Карджин")).toBeNull();
  });
  it("подсказки города: места Осетии и города мира", () => {
    expect(suggestCities("Южная Осетия", "Квай")).toContain("Квайса");
    expect(suggestCities("Южная Осетия", "Ахалг")).toContain("Ленингор");
    expect(suggestCities("Россия", "Орджоникидзе")).toContain("Владикавказ");
    expect(suggestCities("Бельгия", "Verv")).toContain("Вервье");
  });
});

describe("координаты: свой справочник мест Осетии", () => {
  it("«Южная Осетия, Цхинвали» → точка в Цхинвале", async () => {
    const result = await resolveCoordinates(
      "Южная Осетия",
      lookup("Южная Осетия", "Цхинвали"),
      undefined,
      "Цхинвали",
    );
    expect(result).toEqual({
      coordinates: { latitude: 42.2257, longitude: 43.9701 },
      source: "city",
    });
  });
  it("«Южная Осетия, Квайса» → точка в Квайсе", async () => {
    const result = await resolveCoordinates(
      "Южная Осетия",
      lookup("Южная Осетия", "Квайса"),
      undefined,
      "Квайса",
    );
    expect(result.coordinates).toEqual({ latitude: 42.532, longitude: 43.638 });
  });
  it("обязательные написания: Сталинир, Ахалгори, Джава, Знаури, Орджоникидзе", () => {
    const name = (country: string, city: string) => {
      const found = findOssetiaPlace(reference, country, city);
      return found.status === "found" ? found.place.name : found.status;
    };
    expect(name("Южная Осетия", "Сталинир")).toBe("Цхинвал");
    expect(name("Южная Осетия", "Ахалгори")).toBe("Ленингор");
    expect(name("Южная Осетия", "Джава")).toBe("Дзау");
    expect(name("Южная Осетия", "Знаури")).toBe("Знаур");
    expect(name("Россия", "Орджоникидзе")).toBe("Владикавказ");
    expect(name("Россия", "Дзауджикау")).toBe("Владикавказ");
    expect(name("Грузия", "Цхинвали")).toBe("Цхинвал");
  });
  it("тёзок не путаем: два Дзуарикау в Северной Осетии, точку ставит модератор", () => {
    expect(findOssetiaPlace(reference, "Россия", "Дзуарикау").status).toBe("ambiguous");
  });
  it("несуществующий город → без точки, в центр страны не ставим", async () => {
    for (const country of ["Южная Осетия", "Россия", "Грузия"]) {
      const result = await resolveCoordinates(
        country,
        lookup(country, "Нетакогограда"),
        undefined,
        "Нетакогограда",
      );
      expect(result).toEqual({ coordinates: null, source: "manual_required" });
    }
  });
  it("только страна: Южная Осетия в столице, как другие страны", async () => {
    expect((await resolveCoordinates("Южная Осетия", async () => null)).coordinates).toEqual({
      latitude: 42.2257,
      longitude: 43.9701,
    });
  });
  it("Nominatim для Южной Осетии: без страны, строго в рамке Осетии", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify([{ lat: "42.3", lon: "43.9", name: "Тест", addresstype: "village" }]),
        ),
    );
    await nominatimLookup("Южная Осетия", "Тест", fetcher, { viewbox: OSSETIA_VIEWBOX });
    const params = new URL((fetcher.mock.calls[0] as unknown as [string])[0]).searchParams;
    expect(params.has("country")).toBe(false);
    expect(params.get("q")).toBe("Тест");
    expect(params.get("viewbox")).toBe("43.3,43.95,45.2,42");
    expect(params.get("bounded")).toBe("1");
  });
});

describe("город в другой стране и сокращения", () => {
  it("«Южная Осетия, Москва» → предложение «Россия, Москва»", () => {
    expect(suggestCityFix("Южная Осетия", "Москва")).toEqual({
      city: "Москва",
      country: "Россия",
      reason: "country",
    });
  });
  it("«С.Чикола», «Владикавказ город»", () => {
    expect(cleanCity("С.Чикола")).toBe("Чикола");
    expect(cleanCity("Владикавказ город")).toBe("Владикавказ");
  });
});

import { placeReview } from "@/lib/place-review";
describe("очередь модерации: было → предлагается", () => {
  const pending = (country: string, city: string | null) =>
    placeReview({ country, city, status: "pending" }, reference);
  it("опечатка города с точкой из справочника", () => {
    expect(pending("Россия", "Воадикавказ")).toEqual({
      countryFix: null,
      countryCandidates: [],
      cityFix: { city: "Владикавказ", country: null, reason: "typo" },
      ossetia: "found",
    });
  });
  it("страна с городом в одном поле: «Россия москва»", () => {
    expect(pending("Россия москва", null).cityFix).toEqual({
      city: "Москва",
      country: "Россия",
      reason: "extra",
    });
  });
  it("уверенная опечатка страны", () => {
    expect(pending("Росссия", "Иркутск")).toMatchObject({ countryFix: "Россия", cityFix: null });
  });
  it("одобренные: город не предлагаем, страну исправляем", () => {
    expect(
      placeReview({ country: "россия", city: "дигора", status: "approved" }, reference),
    ).toMatchObject({ countryFix: "Россия", cityFix: null });
  });
});
