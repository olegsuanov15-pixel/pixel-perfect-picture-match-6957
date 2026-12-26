import { homePlaces } from "@/data/village-places";
import { placeKey } from "@/lib/villages";

export type PathPlace = { latitude: number; longitude: number };
export type PathVillage = { name: string; center: PathPlace | null; approx: boolean };
/**
 * Откуда взято селение, если оно не из основной статьи: например, «Потерянная Осетия» со ссылкой на объект.
 * village — строка из home_villages; context — ущелье и общество по источнику (помогает выбрать одноимённое селение);
 * name и place — селение из этой строки и его название в village-places.ts, если источник пишет его иначе.
 */
export type VillageSource = { village: string; source: string; credit?: string; url: string; kind?: string; context?: string; name?: string; place?: string };

function villageSources(value: unknown): VillageSource[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is VillageSource => Boolean(item) && typeof item.village === "string" && typeof item.url === "string" && /^https:\/\//.test(item.url));
}

export type FamilyPath = {
  /** Меняется вместе с фамилией и её отметками: по нему карта решает, рисовать ли путь заново. */
  key: string;
  family: string;
  slug: string;
  /** Названия родовых селений, без пояснений вроде «(Мамисонское ущелье) — где жили…». */
  villages: PathVillage[];
  /** Селения, для которых есть координаты: на каждом точка. */
  origins: PathPlace[];
  /** Откуда идут дуги: первое селение с координатами или Владикавказ. */
  origin: PathPlace;
  /** Дуги идут из Владикавказа: селение не указано или его нет на карте. */
  fromVladikavkaz: boolean;
  /** Места отметок; weight — сколько отметок в месте (толщина дуги). */
  destinations: (PathPlace & { weight: number })[];
  /** Источник первого селения (точки старта), если оно внесено по стороннему источнику. */
  source: { credit: string; url: string } | null;
  cities: number;
  countries: number;
};

export const VLADIKAVKAZ: PathPlace = { latitude: 43.02, longitude: 44.68 };

type Mark = { country: string; city: string | null; latitude: number | null; longitude: number | null; weight?: number };

export function familyPath(
  family: { name: string; slug: string },
  details: { home_villages: ReadonlyArray<string> | null; region?: string | null; home_village_sources?: unknown } | null | undefined,
  marks: ReadonlyArray<Mark>,
): FamilyPath {
  const sources = villageSources(details?.home_village_sources);
  const all = (details?.home_villages ?? []).flatMap((raw) => {
    const source = sources.find((item) => item.village === raw);
    const places = source?.name && source.place ? { [source.name]: source.place } : {};
    return homePlaces(raw, `${details?.region ?? ""} ${source?.context ?? ""}`, places).map((village) => ({ village, source }));
  });
  const unique = [...new Map(all.map((item) => [placeKey(item.village.name), item])).values()];
  const villages = unique.map((item) => item.village);
  const origins = villages.flatMap((village) => (village.center ? [village.center] : []));
  // Источник показываем у селения, откуда стартует путь.
  const start = unique.find((item) => item.village.center)?.source ?? (origins.length ? undefined : unique[0]?.source);
  const source = start ? { credit: start.credit || `источник: «${start.source}»`, url: start.url } : null;
  const origin = origins[0] ?? VLADIKAVKAZ;
  const near = (a: PathPlace, b: PathPlace) => Math.abs(a.latitude - b.latitude) < 5e-4 && Math.abs(a.longitude - b.longitude) < 5e-4;
  const destinations: (PathPlace & { weight: number })[] = [];
  for (const mark of marks) {
    if (mark.latitude == null || mark.longitude == null) continue;
    const place = { latitude: mark.latitude, longitude: mark.longitude };
    if (near(place, origin)) continue;
    const weight = mark.weight ?? 1;
    const same = destinations.find((item) => near(item, place));
    if (same) same.weight += weight;
    else destinations.push({ ...place, weight });
  }
  const cities = new Set(marks.filter((mark) => mark.city?.trim()).map((mark) => `${placeKey(mark.country)}|${placeKey(mark.city ?? "")}`)).size;
  const countries = new Set(marks.map((mark) => placeKey(mark.country))).size;
  const key = [family.slug, ...origins.map((place) => `${place.latitude},${place.longitude}`), "→", ...destinations.map((place) => `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}×${place.weight}`)].join("|");
  return { key, family: family.name, slug: family.slug, villages, origins, origin, fromVladikavkaz: !origins.length, destinations, source, cities, countries };
}
