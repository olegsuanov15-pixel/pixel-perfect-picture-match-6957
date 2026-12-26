/**
 * Что показать модератору про место отметки: «было → предлагается» для страны и города и найдена ли точка
 * в справочнике мест Осетии. Ничего не меняет (задание 26.12.2026).
 */
import { findOssetiaPlace, usesOssetiaPlaces, type OssetiaPlace } from "./ossetia-places";
import { matchCountry, suggestCityFix, type CityFix } from "./place-match";
import { canonicalCity } from "./place-suggest";

export type PlaceReview = {
  /** Страна из списка вместо написанной: исправляется само при уверенном совпадении. */
  countryFix: string | null;
  /** Похожие страны, если уверенного варианта нет. */
  countryCandidates: string[];
  cityFix: { city: string; country: string | null; reason: CityFix["reason"] } | null;
  /** Есть ли место в справочнике Осетии (только для Южной Осетии, России и Грузии). */
  ossetia: "found" | "ambiguous" | "none" | null;
};

export function placeReview(
  mark: { country: string; city: string | null; status: string },
  places: readonly OssetiaPlace[],
): PlaceReview {
  const country = matchCountry(mark.country);
  const countryFix =
    country.kind === "confident" || (country.kind === "exact" && country.name !== mark.country)
      ? country.name
      : null;
  const countryCandidates = country.kind === "unsure" ? country.candidates : [];
  // «Россия москва» в поле страны: город из этого поля, если отдельного города нет.
  const cityInCountry =
    country.kind === "unsure" && country.city && !mark.city
      ? canonicalCity(country.candidates[0] ?? "", country.city)
      : null;
  const effectiveCountry =
    countryFix ?? (cityInCountry ? (countryCandidates[0] ?? mark.country) : mark.country);
  const fix =
    mark.status === "pending" ? suggestCityFix(effectiveCountry, cityInCountry ?? mark.city) : null;
  const cityFix = fix
    ? { city: fix.city, country: fix.country ?? null, reason: fix.reason }
    : cityInCountry
      ? { city: cityInCountry, country: countryCandidates[0] ?? null, reason: "extra" as const }
      : null;
  const targetCountry = cityFix?.country ?? effectiveCountry;
  const targetCity = cityFix?.city ?? mark.city;
  const ossetia =
    places.length && usesOssetiaPlaces(targetCountry) && targetCity
      ? findOssetiaPlace(places, targetCountry, targetCity).status
      : null;
  return { countryFix, countryCandidates, cityFix, ossetia };
}
