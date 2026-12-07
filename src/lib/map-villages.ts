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
  /** Пометки к фамилиям в этом селе по id фамилии («Гутнов предполагает Верхний Унал, с. 469»). */
  familyNotes?: Record<string, string>;
  /** Своих координат в источниках нет: стоит в точке соседнего села. */
  approx?: boolean;
};

export type VillageEntry = {
  name: string;
  latitude: number;
  longitude: number;
  family: VillageFamily;
  /** Название без «Верхний/Нижний», а сёл два: точка стоит посередине. */
  uncertain?: boolean;
  /** Подпись такой точки, если сёла не «Верхний и Нижний». */
  uncertainNote?: string;
  approx?: boolean;
  /** Пометка источника к селу у этой фамилии. */
  familyNote?: string;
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
    const sources = Array.isArray(row.home_village_sources) ? (row.home_village_sources as { village?: unknown; note?: unknown }[]) : [];
    for (const raw of row.home_villages ?? []) {
      const origin = raw.split("→")[0] ?? "";
      const note = sources.find((item) => item?.village === raw && typeof item.note === "string")?.note as string | undefined;
      for (const place of homePlaces(origin, row.region ?? "")) {
        if (place.center)
          entries.push({
            name: place.name,
            ...place.center,
            family,
            ...(place.ambiguous ? { uncertain: true, ...(place.ambiguousNote ? { uncertainNote: place.ambiguousNote } : {}) } : place.approx ? { approx: true } : {}),
            ...(note ? { familyNote: note } : place.sourceName ? { familyNote: `в источнике: ${place.sourceName}` } : {}),
          });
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
      if (entry.familyNote) same.familyNotes = { ...same.familyNotes, [entry.family.id]: entry.familyNote };
      continue;
    }
    groups.push({
      key,
      id: "",
      name: entry.name,
      latitude: entry.latitude,
      longitude: entry.longitude,
      families: [entry.family],
      ...(entry.uncertain ? { note: entry.uncertainNote ?? UNCERTAIN_NOTE } : {}),
      ...(entry.approx ? { approx: true } : {}),
      ...(entry.familyNote ? { familyNotes: { [entry.family.id]: entry.familyNote } } : {}),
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

/** Сёла в одной точке с данным (ближе 50 м, другое название): в карточке показываются отдельными строками. */
export function sameSpot(villages: readonly MapVillage[], village: MapVillage) {
  return villages.filter((other) => other.id !== village.id && distanceKm(other, village) < 0.05);
}

/** «3 фамилии» для списка кластера и строки села. */
export const familiesCount = (count: number) =>
  `${count} ${plural(count, "фамилия", "фамилии", "фамилий")}`;
