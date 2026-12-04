import { villageCenter } from "@/data/village-places";
import { placeKey } from "@/lib/villages";

export type PathPlace = { latitude: number; longitude: number };
export type PathVillage = { name: string; center: PathPlace | null };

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
  destinations: PathPlace[];
  cities: number;
  countries: number;
};

export const VLADIKAVKAZ: PathPlace = { latitude: 43.02, longitude: 44.68 };

/** «Тли (Мамисонское ущелье) — где жили Суановы» → «Тли»; «Стур-Дигора» остаётся как есть. */
export function villageLabel(raw: string) {
  return raw.split(/\s*\(|\s+[—–-]\s+|,\s*/)[0]?.trim() ?? "";
}

type Mark = { country: string; city: string | null; latitude: number | null; longitude: number | null };

export function familyPath(family: { name: string; slug: string }, homeVillages: ReadonlyArray<string> | null | undefined, marks: ReadonlyArray<Mark>): FamilyPath {
  const names = [...new Map((homeVillages ?? []).map(villageLabel).filter(Boolean).map((name) => [placeKey(name), name])).values()];
  const villages = names.map((name) => ({ name, center: villageCenter(name) }));
  const origins = villages.flatMap((village) => (village.center ? [village.center] : []));
  const origin = origins[0] ?? VLADIKAVKAZ;
  const near = (a: PathPlace, b: PathPlace) => Math.abs(a.latitude - b.latitude) < 5e-4 && Math.abs(a.longitude - b.longitude) < 5e-4;
  const destinations: PathPlace[] = [];
  for (const mark of marks) {
    if (mark.latitude == null || mark.longitude == null) continue;
    const place = { latitude: mark.latitude, longitude: mark.longitude };
    if (near(place, origin) || destinations.some((item) => near(item, place))) continue;
    destinations.push(place);
  }
  const cities = new Set(marks.filter((mark) => mark.city?.trim()).map((mark) => `${placeKey(mark.country)}|${placeKey(mark.city ?? "")}`)).size;
  const countries = new Set(marks.map((mark) => placeKey(mark.country))).size;
  const key = [family.slug, ...origins.map((place) => `${place.latitude},${place.longitude}`), "→", ...destinations.map((place) => `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`)].join("|");
  return { key, family: family.name, slug: family.slug, villages, origins, origin, fromVladikavkaz: !origins.length, destinations, cities, countries };
}
