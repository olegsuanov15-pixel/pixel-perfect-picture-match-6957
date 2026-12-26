import { countryCode, validCoordinates, type Coordinates } from "./coordinate-resolution";

/** Nominatim требует узнаваемый User-Agent и не больше одного запроса в секунду. */
export const NOMINATIM_USER_AGENT = "ironkarta/1.0 (ossetia.live)";
export const NOMINATIM_INTERVAL_MS = 1100;

// Населённые пункты и их административные границы; остров, регион или улица под видом города не подходят.
const SETTLEMENT = new Set(["city", "town", "village", "hamlet", "municipality", "suburb", "borough", "city_district", "quarter", "neighbourhood"]);

type Hit = { lat: string; lon: string; name?: string; addresstype?: string; type?: string };

let lastRequest = 0;
async function throttle() {
  const wait = lastRequest + NOMINATIM_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();
}

/**
 * Центр города (или страны, если города нет) по OpenStreetMap.
 * null — место не найдено; исключение — сервис недоступен.
 */
export async function nominatimLookup(
  country: string,
  city: string | null,
  fetcher: typeof fetch = fetch,
  options: { viewbox?: { west: number; south: number; east: number; north: number } } = {},
): Promise<Coordinates | null> {
  const params = new URLSearchParams({ format: "json", limit: "1", "accept-language": "ru" });
  if (options.viewbox && city?.trim()) {
    // Южная Осетия: OSM ведёт её как часть Грузии, поэтому без страны, но строго внутри рамки Осетии.
    const { west, south, east, north } = options.viewbox;
    params.set("q", city.trim());
    params.set("viewbox", `${west},${north},${east},${south}`);
    params.set("bounded", "1");
  } else {
    // Код ISO надёжнее русского названия страны; «Южная Осетия» и подобное уходят как есть.
    params.set("country", countryCode(country) ?? country.trim());
    if (city?.trim()) params.set("city", city.trim());
  }
  await throttle();
  let response: Response;
  try {
    response = await fetcher(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { "User-Agent": NOMINATIM_USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    console.error("Nominatim request failed", error instanceof Error ? error.message : error);
    throw new Error("Сервис координат недоступен");
  }
  if (!response.ok) {
    console.error(`Nominatim failed [${response.status}]`);
    throw new Error("Сервис координат недоступен");
  }
  const hits = (await response.json()) as Hit[];
  const hit = hits[0];
  if (!hit) return null;
  const kind = hit.addresstype ?? hit.type ?? "";
  // Город-регион (Осло, Берлин, Гамбург) записан в OSM как округ или земля; берём его, если имя совпадает.
  const sameName = (hit.name ?? "").trim().toLowerCase() === (city ?? "").trim().toLowerCase();
  const accepted = city?.trim() ? SETTLEMENT.has(kind) || (sameName && ["county", "state", "province", "region"].includes(kind)) : kind === "country";
  if (!accepted) return null;
  const coords = { latitude: Number(hit.lat), longitude: Number(hit.lon) };
  return validCoordinates(coords) ? coords : null;
}
