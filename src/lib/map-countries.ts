/** Отметки на карте по странам: для дуг интро и для меток стран на общем виде. */

export type CountryPoint = { country?: string | null; latitude: number | null; longitude: number | null };

export type CountryStat = {
  key: string;
  /** Написание, которое встречается чаще всего. */
  name: string;
  count: number;
  /** Среднее координат всех отметок страны: сюда ведёт дуга интро и здесь стоит метка страны. */
  latitude: number;
  longitude: number;
  /** Рамка всех отметок страны: [[запад, юг], [восток, север]]. */
  bounds: [[number, number], [number, number]];
};

/** Страны рядом со стартом: в интро у них нет дуги. */
export const HOME_COUNTRIES = new Set(["россия", "южная осетия"]);

export const countryKey = (name: string) => name.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");

/** Страны с числом отметок, по убыванию. Отметки без страны или координат не считаются. */
export function countryStats(points: ReadonlyArray<CountryPoint>): CountryStat[] {
  const byCountry = new Map<string, { names: Map<string, number>; count: number; lat: number; lng: number; west: number; south: number; east: number; north: number }>();
  for (const point of points) {
    const name = point.country?.trim();
    const { latitude: lat, longitude: lng } = point;
    if (!name || lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const key = countryKey(name);
    const entry = byCountry.get(key) ?? { names: new Map(), count: 0, lat: 0, lng: 0, west: lng, south: lat, east: lng, north: lat };
    entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
    entry.count += 1;
    entry.lat += lat;
    entry.lng += lng;
    entry.west = Math.min(entry.west, lng);
    entry.east = Math.max(entry.east, lng);
    entry.south = Math.min(entry.south, lat);
    entry.north = Math.max(entry.north, lat);
    byCountry.set(key, entry);
  }
  return [...byCountry.entries()]
    .map(([key, entry]) => ({
      key,
      name: [...entry.names.entries()].sort((a, b) => b[1] - a[1])[0]![0],
      count: entry.count,
      latitude: entry.lat / entry.count,
      longitude: entry.lng / entry.count,
      bounds: [
        [entry.west, entry.south],
        [entry.east, entry.north],
      ] as [[number, number], [number, number]],
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
}

/** Текст метки страны: «Испания 142»; у стран с малым числом отметок — только число. */
export const COUNTRY_NAME_MIN = 5;
export function countryLabel(stat: Pick<CountryStat, "name" | "count">) {
  return stat.count >= COUNTRY_NAME_MIN ? { name: stat.name, count: String(stat.count) } : { name: "", count: String(stat.count) };
}
