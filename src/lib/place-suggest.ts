import catalog from "@/data/place-catalog.json";

type CityRow = { name: string; aliases?: string[] };
type CountryRow = { name: string; aliases: string[] };

const countries = catalog.countries as CountryRow[];
const cities = catalog.cities as Record<string, CityRow[]>;

/** Регистр, ё, осетинские æ и ъ не мешают узнать то же название. */
export function placeFold(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[æӕ]/g, "а")
    .replace(/ъ/g, "")
    .replace(/\s+/g, " ");
}

const countryByFold = new Map<string, string>();
for (const country of countries) {
  countryByFold.set(placeFold(country.name), country.name);
  for (const alias of country.aliases) countryByFold.set(placeFold(alias), country.name);
}

const cityByCountry = new Map<string, Map<string, string>>();
const cityToken = new Map<string, string>();
for (const [country, list] of Object.entries(cities)) {
  const index = new Map<string, string>();
  for (const city of list) {
    const names = [city.name, ...(city.aliases ?? [])];
    for (const name of names) {
      const key = placeFold(name);
      if (!key) continue;
      if (!index.has(key)) index.set(key, city.name);
      const previous = cityToken.get(key);
      if (!previous) cityToken.set(key, city.name);
      else if (previous !== city.name) cityToken.set(key, "");
    }
  }
  cityByCountry.set(country, index);
}

export function canonicalCountry(value: string) {
  const trimmed = value.trim();
  return countryByFold.get(placeFold(trimmed)) ?? trimmed;
}

export function canonicalCity(country: string, city: string) {
  const trimmed = city.trim();
  const index = cityByCountry.get(canonicalCountry(country));
  return index?.get(placeFold(trimmed)) ?? trimmed;
}

/** Одно место: Приневи и Принеу — одна деревня, США и полное название страны — одна страна. */
export function samePlaceName(left: string | null | undefined, right: string | null | undefined) {
  const a = placeToken(left ?? "");
  const b = placeToken(right ?? "");
  return a === b;
}

function placeToken(value: string) {
  const folded = placeFold(value);
  if (!folded) return "";
  const country = countryByFold.get(folded);
  if (country) return `country:${placeFold(country)}`;
  const city = cityToken.get(folded);
  if (city) return `city:${placeFold(city)}`;
  return folded;
}

function prefixHit(query: string, name: string) {
  const folded = placeFold(name);
  return folded.startsWith(query) || folded.split(" ").some((part) => part.startsWith(query));
}

export function suggestCountries(query: string, limit = 8) {
  const key = placeFold(query);
  const hits: string[] = [];
  for (const country of countries) {
    if (key && !prefixHit(key, country.name) && !country.aliases.some((alias) => prefixHit(key, alias))) continue;
    hits.push(country.name);
    if (hits.length >= limit) break;
  }
  return hits;
}

export function suggestCities(country: string, query: string, limit = 8) {
  const list = cities[canonicalCountry(country)] ?? [];
  const key = placeFold(query);
  const hits: string[] = [];
  for (const city of list) {
    const names = [city.name, ...(city.aliases ?? [])];
    if (key && !names.some((name) => prefixHit(key, name) || placeFold(name) === key)) continue;
    hits.push(city.name);
    if (hits.length >= limit) break;
  }
  return hits;
}
