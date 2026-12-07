import { queryOptions } from "@tanstack/react-query";
import type { MonumentKind } from "@/components/ironkarta/world-map";
import type { FamilyRecord } from "./catalog-rules";
import { familyKey } from "./family-normalization";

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
 * К фамилии привязываются только родовые памятники (башни, склепы, святилища фамилии), pravila-ironkarta.md, п. 6.
 * Памятники человеку фамилию не получают: 532 «Мизур. Памятник Коста Хетагурову».
 */
export const NOT_FAMILY_MONUMENTS = new Set([532]);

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
