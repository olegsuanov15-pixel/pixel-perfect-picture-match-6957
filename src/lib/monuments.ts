import { queryOptions } from "@tanstack/react-query";
import type { MonumentKind } from "@/components/ironkarta/world-map";
import type { FamilyRecord } from "./catalog-rules";
import { familyKey } from "./family-normalization";
import monumentPeople from "@/data/monument-people.json";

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
]);
export const NOT_FAMILY_MONUMENTS = new Set([...VILLAGE_MONUMENTS, ...MONUMENT_PEOPLE.map((item) => item.monument)]);

/** Памятники селения: название памятника в «Потерянной Осетии» начинается с названия села и точки. */
export function villageMonuments(monuments: readonly Monument[], village: string) {
  const name = village.replace(/\s*\(.*$/, "").trim(); // «Зинцар (Ардонское ущелье, …)» → «Зинцар»
  // Запись без точки («Зинцар») — само село в «Потерянной Осетии», не памятник.
  return monuments.filter((monument) => monument.name.includes(".") && monument.name.split(".")[0]?.trim() === name);
}

/** Данные грузятся отдельным файлом только на вкладке «Памятники» и на странице фамилии. */
export const monumentsQuery = () =>
  queryOptions({
    queryKey: ["monuments"],
    queryFn: async () =>
      ((await import("@/data/monuments.json")).default as Monument[]).map((monument) =>
        NOT_FAMILY_MONUMENTS.has(monument.id) ? { ...monument, families: [] } : monument,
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
