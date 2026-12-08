import { queryOptions } from "@tanstack/react-query";
import type { MonumentKind } from "@/components/ironkarta/world-map";
import type { FamilyRecord } from "./catalog-rules";
import { familyKey } from "./family-normalization";
import monumentPeople from "@/data/monument-people.json";
import { homePlaces } from "@/data/village-places";
import { distanceKm } from "./map-villages";

/** Памятник культуры из «Потерянной Осетии» (src/data/monuments.json, собирается scripts/build-monuments.py). */
export type Monument = {
  id: number;
  name: string;
  kind: MonumentKind;
  purpose?: string;
  gorge?: string;
  society?: string;
  status?: string;
  condition?: string;
  /** n — как в источнике; f — наша фамилия, если связь подтверждена при сборке (см. scripts/build-monuments.py). */
  families?: { n: string; f?: string }[];
  lat: number;
  lng: number;
};

export const MONUMENT_KIND_LABEL: Record<MonumentKind, string> = {
  tower: "Башня, замок",
  crypt: "Склеп, могильник",
  shrine: "Святилище",
  dwelling: "Жилое",
  memorial: "Памятный знак",
  other: "Прочее",
};

/** Чипы фильтра над картой: «Все» и три самых частых типа. */
export const MONUMENT_FILTERS = [
  { id: "all", label: "Все" },
  { id: "tower", label: "Башни" },
  { id: "crypt", label: "Склепы" },
  { id: "shrine", label: "Святилища" },
] as const;
export type MonumentFilter = (typeof MONUMENT_FILTERS)[number]["id"];

/** «федерального значения» → «Памятник федерального значения»; «вновь выявленный» → «Вновь выявленный». */
export function monumentStatus(status: string) {
  return status.endsWith("значения") ? `Памятник ${status}` : (status[0]?.toUpperCase() ?? "") + status.slice(1);
}

export const monumentUrl = (monument: Pick<Monument, "id">) => `https://lostosetia.ru/object/${monument.id}/`;
export const monumentPointId = (monument: Pick<Monument, "id">) => `monument:${monument.id}`;

/**
 * Памятник одному человеку (дом, памятник поэту). У рода в памятниках не показывается; связь «человек — фамилия»
 * хранится в src/data/monument-people.json для будущего блока «Известные представители фамилии».
 */
export type MonumentPerson = { monument: number; person: string; family: string; quote: string };
export const MONUMENT_PEOPLE = monumentPeople as MonumentPerson[];

/**
 * К фамилии привязывается только то, что принадлежит роду или поставлено в память рода (pravila-ironkarta.md, п. 6).
 * Сельские и общие объекты относятся к селу: связь «Потерянной Осетии» с фамилиями села у них не показывается.
 */
export const VILLAGE_MONUMENTS = new Set([
  650, // Владикавказ, здание торговой фирмы (Типография): не родовое
  1201, // Зинцар, памятник жителям Зинцара и Цамада, павшим в ВОВ: память села
  19, // Лац, церковь: ни «Потерянная Осетия», ни Тменов (с. 72) не называют строителей или владельцев
  417, // Дзивгис, крепость: Тменов (с. 106) и Гутнов (2012, с. 172–173) не называют фамилию-владельца
  523, // Даргавс, цырты: в описании фамилия не названа (список «связь с фамилиями» — фамилии села)
  529, // Джимара, цырты: в описании фамилия не названа; Тменов, с. 41, без фамилий
  796, // Владикавказ, ул. Г. Баева 49: городской дом
  // Церкви сёл (решение владельца 8.12.2026, вечер, п. 13): в описании «Потерянной Осетии» строитель или владелец
  // не назван, список «Связь с фамилиями» — фамилии села.
  367, // Зруг, Успенская церковь (была у Абоевых, Козаевых, Кайтмазовых, Хозиевых, Боциевых)
  18, // Хидикус, церковь Жен-Мироносиц
  756, // Какадур, церковь св. Илии, 1840 г.
  784, // Харисджин, церковь св. Иоанна Крестителя
]);
export const NOT_FAMILY_MONUMENTS = new Set([...VILLAGE_MONUMENTS, ...MONUMENT_PEOPLE.map((item) => item.monument)]);

/** Памятник относится к селу, если стоит в пределах 1 км от его точки (как «одно селение = одна точка»). */
export const VILLAGE_MONUMENT_KM = 1;

export type VillageMonumentGroup = { name: string; monuments: Monument[] };

/**
 * Памятники селения по координатам, а не по названию: «Потерянная Осетия» называет объекты посёлка «Верхний Мизур».
 * Запись home_villages может дать несколько сёл («Верхний и Нижний Мизур»): у каждого своя группа. Неясная точка
 * («Мизур», «Унал») стоит в условной середине, поэтому памятники берутся у сёл-кандидатов. Памятник попадает
 * в одну группу, к ближайшему селу. Запись без точки в названии («Зинцар») — само село, не памятник.
 */
export function villageMonumentGroups(monuments: readonly Monument[], raw: string, region = ""): VillageMonumentGroup[] {
  const spots = homePlaces(raw, region).flatMap((place) =>
    place.candidates?.length
      ? place.candidates.flatMap((name) => homePlaces(name, region).filter((item) => item.center))
      : place.center
        ? [place]
        : [],
  );
  const unique = spots.filter((spot, index) => spots.findIndex((other) => other.name === spot.name) === index);
  const groups = unique.map((spot) => ({ name: spot.name, monuments: [] as Monument[] }));
  for (const monument of monuments) {
    if (!monument.name.includes(".")) continue;
    const at = { latitude: monument.lat, longitude: monument.lng };
    let best = -1;
    let bestKm = VILLAGE_MONUMENT_KM;
    unique.forEach((spot, index) => {
      const km = distanceKm(spot.center!, at);
      if (km <= bestKm) [best, bestKm] = [index, km];
    });
    if (best >= 0) groups[best]!.monuments.push(monument);
  }
  return groups.filter((group) => group.monuments.length);
}

/**
 * Памятники рода по другому источнику, когда в «Потерянной Осетии» фамилии у объекта нет. Только то, что
 * источник прямо называет памятником рода (pravila-ironkarta.md, п. 6); название сверено со сканом.
 */
export const SOURCE_FAMILY_MONUMENTS: { monument: number; family: string; source: string }[] = [
  // Тменов, 1984, № 662, с. 140: «Галуан Магкаевых (Магкæты галуан)» на Зарамагском утесе, Нижний Зарамаг.
  { monument: 142, family: "Магкаевы", source: "Тменов, 1984, с. 140" },
  // Тменов, 1984, № 663, с. 141: «Башня Магкаевых (Магкæты мæсыг)», в 30–40 м к югу от галуана.
  { monument: 143, family: "Магкаевы", source: "Тменов, 1984, с. 141" },
];

const withSourceFamilies = (monument: Monument): Monument => {
  const extra = SOURCE_FAMILY_MONUMENTS.filter((item) => item.monument === monument.id)
    .filter((item) => !(monument.families ?? []).some((family) => family.f === item.family))
    .map((item) => ({ n: item.family, f: item.family }));
  return extra.length ? { ...monument, families: [...(monument.families ?? []), ...extra] } : monument;
};

/** Данные грузятся отдельным файлом только на вкладке «Памятники» и на странице фамилии. */
export const monumentsQuery = () =>
  queryOptions({
    queryKey: ["monuments"],
    queryFn: async () =>
      ((await import("@/data/monuments.json")).default as Monument[]).map((monument) =>
        NOT_FAMILY_MONUMENTS.has(monument.id) ? { ...monument, families: [] } : withSourceFamilies(monument),
      ),
    staleTime: Infinity,
  });

/**
 * Фамилии каталога по ключу названия и вариантов написания. Связь в monuments.json хранится названием фамилии;
 * после переименования старое название остаётся вариантом написания, и ссылка не теряется.
 */
export function familiesByKey<T extends FamilyRecord>(families: readonly T[]) {
  const map = new Map<string, T>();
  for (const family of families) for (const alias of family.aliases) if (!map.has(familyKey(alias))) map.set(familyKey(alias), family);
  for (const family of families) map.set(familyKey(family.name), family);
  return map;
}

/** Фамилии памятника: ссылка только там, где связь подтверждена при сборке. */
export function monumentFamilies<T extends FamilyRecord>(monument: Monument, byKey: Map<string, T>) {
  return (monument.families ?? []).map((item) => ({ label: item.n, family: item.f ? (byKey.get(familyKey(item.f)) ?? null) : null }));
}

export function monumentsOfFamily<T extends FamilyRecord>(monuments: readonly Monument[], family: T, byKey: Map<string, T>) {
  return monuments.filter((monument) => (monument.families ?? []).some((item) => item.f && byKey.get(familyKey(item.f))?.id === family.id));
}
