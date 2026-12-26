/**
 * Свой справочник мест Южной и Северной Осетии (таблица ossetia_places, сборщик scripts/mesta/build-places.py).
 * Nominatim (OSM) ведёт Южную Осетию как часть Грузии, и запрос «Южная Осетия, Цхинвал» там ничего не находит.
 * Поэтому для стран «Южная Осетия», «Россия» и «Грузия» координаты сначала ищутся здесь.
 */
import type { Coordinates } from "./coordinate-resolution";
import { cleanCity } from "./place-match";
import { canonicalCountry, placeFold } from "./place-suggest";

export type OssetiaPlace = {
  name: string;
  aliases: readonly string[];
  latitude: number;
  longitude: number;
  kind: string;
  region: "Южная Осетия" | "Северная Осетия";
  sources: readonly string[];
};

/** Страны, где место может оказаться в Осетии. В «Грузии» ищем по всему справочнику: так её ведёт OSM. */
const REGIONS: Record<string, readonly OssetiaPlace["region"][]> = {
  "Южная Осетия": ["Южная Осетия"],
  Россия: ["Северная Осетия"],
  Грузия: ["Южная Осетия"],
};

/** Страны, где без найденного города точку не ставим вовсе, даже в столицу: «Россия» и «Грузия» слишком большие. */
export const NO_COUNTRY_FALLBACK = new Set(["Южная Осетия", "Россия", "Грузия"]);

export function usesOssetiaPlaces(country: string) {
  return canonicalCountry(country) in REGIONS;
}

/** Рамка Осетии для Nominatim (как в правилах п. 6): широта 42.0–43.95, долгота 43.3–45.2. */
export const OSSETIA_VIEWBOX = { west: 43.3, south: 42.0, east: 45.2, north: 43.95 };

const RANK: Record<string, number> = { city: 0, town: 1, village: 2, hamlet: 3 };
const sourceRank = (place: OssetiaPlace) =>
  place.sources.includes("Иронкарта (villages)")
    ? 0
    : place.sources.includes("OpenStreetMap")
      ? 1
      : 2;

function distanceKm(a: OssetiaPlace, b: OssetiaPlace) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export type OssetiaLookup =
  | { status: "found"; place: OssetiaPlace; coords: Coordinates }
  | { status: "ambiguous"; places: OssetiaPlace[] }
  | { status: "none" };

/**
 * Место по стране и городу. Тёзок не путаем: два села с одним названием в разных местах дают «ambiguous»,
 * и точку ставит модератор. Исключения: основное название важнее варианта написания; город или посёлок
 * важнее одноимённого хутора; записи одного места из разных источников (ближе 5 км) считаются одним местом.
 */
export function findOssetiaPlace(
  places: readonly OssetiaPlace[],
  country: string,
  city: string | null | undefined,
): OssetiaLookup {
  const regions = REGIONS[canonicalCountry(country)];
  const raw = (city ?? "").trim();
  if (!regions || !raw) return { status: "none" };
  for (const query of [...new Set([raw, cleanCity(raw)])].filter(Boolean)) {
    const key = placeFold(query);
    const hits = places.filter(
      (place) =>
        regions.includes(place.region) &&
        [place.name, ...place.aliases].some((name) => placeFold(name) === key),
    );
    const picked = pick(hits, key);
    if (picked) return picked;
  }
  return { status: "none" };
}

function pick(hits: OssetiaPlace[], key: string): OssetiaLookup | null {
  if (hits.length === 0) return null;
  const found = (place: OssetiaPlace): OssetiaLookup => ({
    status: "found",
    place,
    coords: { latitude: place.latitude, longitude: place.longitude },
  });
  if (hits.length === 1) return found(hits[0]!);
  const primary = hits.filter((place) => placeFold(place.name) === key);
  if (primary.length === 1) return found(primary[0]!);
  const pool = primary.length ? primary : hits;
  if (pool.every((place) => distanceKm(place, pool[0]!) <= 5))
    return found([...pool].sort((a, b) => sourceRank(a) - sourceRank(b))[0]!);
  const top = Math.min(...pool.map((place) => RANK[place.kind] ?? 3));
  const best = pool.filter((place) => (RANK[place.kind] ?? 3) === top);
  if (top <= 1 && best.length === 1) return found(best[0]!);
  return { status: "ambiguous", places: pool };
}

/** Строки таблицы ossetia_places → места справочника. */
export function fromRows(
  rows: readonly {
    name: string;
    aliases: string[] | null;
    latitude: number;
    longitude: number;
    kind: string;
    region: string;
    sources: string[] | null;
  }[],
): OssetiaPlace[] {
  return rows
    .filter((row) => row.region === "Южная Осетия" || row.region === "Северная Осетия")
    .map((row) => ({
      ...row,
      aliases: row.aliases ?? [],
      sources: row.sources ?? [],
      region: row.region as OssetiaPlace["region"],
    }));
}
