import { homePlaces } from "@/data/village-places";
import { plural } from "./family-normalization";
import { placeKey, slugPart, type VillageFamily, type VillageSource } from "./villages";

/** Одно село на карте: точка, название без пояснений и фамилии, которые оттуда. */
export type MapVillage = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  families: VillageFamily[];
  /** Подпись к точке, если источник не уточняет, какое из двух сёл («Верхний или Нижний, по источнику не ясно»). */
  note?: string;
};

export type VillageEntry = {
  name: string;
  latitude: number;
  longitude: number;
  family: VillageFamily;
  /** Название без «Верхний/Нижний», а сёл два: точка стоит посередине. */
  uncertain?: boolean;
};

export const UNCERTAIN_NOTE = "Верхний или Нижний, по источнику не ясно";

/** Запись родового села, которую нельзя поставить на карту: нет координат или неясно, какое из двух сёл. */
export type UnplacedVillage = { name: string; family: string; ambiguous: boolean };

/** Записи одного села сливаются, если до них не больше 1 км (pravila-ironkarta.md, п. 6). */
export const SAME_VILLAGE_KM = 1;

export function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Родовые сёла фамилий → записи с координатами. Из «Луар (Алагирское ущелье) → Тли» на карту идёт
 * только «Луар»: пояснение в скобках служебное, а переселение после «→» относится к фамилии и
 * показывается на её странице.
 */
export function villageEntries(
  families: readonly VillageFamily[],
  details: readonly VillageSource[],
) {
  const byId = new Map(families.map((family) => [family.id, family]));
  const entries: VillageEntry[] = [];
  const unplaced: UnplacedVillage[] = [];
  for (const row of details) {
    const family = byId.get(row.family_id);
    if (!family) continue;
    for (const raw of row.home_villages ?? []) {
      const origin = raw.split("→")[0] ?? "";
      for (const place of homePlaces(origin, row.region ?? "")) {
        if (place.center)
          entries.push({ name: place.name, ...place.center, family, ...(place.ambiguous ? { uncertain: true } : {}) });
        else unplaced.push({ name: place.name, family: family.name, ambiguous: place.ambiguous });
      }
    }
  }
  return { entries, unplaced };
}

/**
 * Одно село = одна точка: записи с одинаковым названием в пределах 1 км. «Верхний X», «Нижний X»
 * и «Стыр X» — другие названия, это разные сёла, даже если стоят рядом.
 */
export function groupVillages(entries: readonly VillageEntry[]): MapVillage[] {
  const groups: (MapVillage & { key: string })[] = [];
  for (const entry of entries) {
    const key = placeKey(entry.name);
    const same = groups.find(
      (group) => group.key === key && distanceKm(group, entry) <= SAME_VILLAGE_KM,
    );
    if (same) {
      if (!same.families.some((family) => family.id === entry.family.id))
        same.families.push(entry.family);
      continue;
    }
    groups.push({
      key,
      id: "",
      name: entry.name,
      latitude: entry.latitude,
      longitude: entry.longitude,
      families: [entry.family],
      ...(entry.uncertain ? { note: UNCERTAIN_NOTE } : {}),
    });
  }
  const used = new Set<string>();
  return groups
    .sort((a, b) => a.name.localeCompare(b.name, "ru") || a.latitude - b.latitude)
    .map(({ key: _key, ...village }) => {
      const base = `village:${slugPart(village.name) || "selenie"}`;
      let id = base;
      for (let copy = 2; used.has(id); copy += 1) id = `${base}-${copy}`;
      used.add(id);
      return {
        ...village,
        id,
        families: [...village.families].sort((a, b) => a.name.localeCompare(b.name, "ru")),
      };
    });
}

/** «3 фамилии» для списка кластера и строки села. */
export const familiesCount = (count: number) =>
  `${count} ${plural(count, "фамилия", "фамилии", "фамилий")}`;
