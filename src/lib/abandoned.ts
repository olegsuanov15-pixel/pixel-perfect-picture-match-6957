import { queryOptions } from "@tanstack/react-query";
import { placeKey } from "./villages";
import { levenshtein } from "./family-normalization";
import { splitHomeVillages } from "@/data/village-places";

export type AbandonedState = "ruins" | "dying";

/** Покинутое село из «Потерянной Осетии» (src/data/abandoned-villages.json, собирается scripts/build-abandoned.py). */
export type AbandonedVillage = {
  id: number;
  name: string;
  state: AbandonedState;
  gorge?: string;
  society?: string;
  condition?: string;
  /** n — как в источнике; f — наша фамилия, если связь подтверждена при сборке. */
  families?: { n: string; f?: string }[];
  monuments?: { id: number; name: string }[];
  lat: number;
  lng: number;
};

export const ABANDONED_STATE_LABEL: Record<AbandonedState, string> = {
  ruins: "развалины",
  dying: "на грани вымирания",
};

/** Чипы над картой во вкладке «Селения». */
export const VILLAGE_FILTERS = [
  { id: "all", label: "Все" },
  { id: "alive", label: "Живые" },
  { id: "abandoned", label: "Покинутые" },
] as const;
export type VillageFilter = (typeof VILLAGE_FILTERS)[number]["id"];

export const abandonedPointId = (village: Pick<AbandonedVillage, "id">) => `abandoned:${village.id}`;
export const abandonedUrl = (village: Pick<AbandonedVillage, "id">) => `https://lostosetia.ru/object/${village.id}/`;
/** «?» в источнике — село без названия. */
export const abandonedName = (village: Pick<AbandonedVillage, "name">) => (village.name.replace(/[?\s]/g, "") ? village.name : "Название неизвестно");

/**
 * Записи «Потерянной Осетии», которые не показываем как покинутые: источники с ними расходятся.
 * 1203 «Мизур» (раздел «развалины», без описания) стоит в посёлке Мизур, а посёлок живой: Цагаева, ч. 2, с. 187
 * («Мызур (Мизур). Рабочий поселок…»); покинут Верхний Мизур, он же Стыр Мизур («Потерянная Осетия», объект 116).
 */
export const NOT_ABANDONED = new Set([1203]);

export const abandonedQuery = () =>
  queryOptions({
    queryKey: ["abandoned-villages"],
    queryFn: async () =>
      ((await import("@/data/abandoned-villages.json")).default as AbandonedVillage[]).filter(
        (village) => !NOT_ABANDONED.has(village.id),
      ),
    staleTime: Infinity,
  });

/** Ключ названия без пояснений в скобках: «Биз (Старый)» → «биз». */
const nameKey = (value: string) => placeKey(value.replace(/\([^)]*\)/g, " ").replace(/\.$/, ""));

const QUALIFIER = /^(старый|старая|старое|нижний|нижняя|нижнее|верхний|верхняя|верхнее|новый|новая|новое)$/;
const clean = (value: string) => nameKey(value).replace(/[?]/g, "").trim();

/**
 * Написания покинутого села: «Назиджин (Назигин, Назгин)» → назиджин, назигин, назгин; «Урсдон. Крепость…» → урсдон;
 * «Задалеск (Нижний)» → нижний задалеск (пометка в скобках — часть названия, а не другое написание).
 */
function abandonedVariants(value: string) {
  const head = value.split(/\.\s/)[0] ?? value;
  const inner = [...head.matchAll(/\(([^)]*)\)/g)].flatMap((match) => (match[1] ?? "").split(/[,;]/).map((item) => item.trim()));
  const qualifier = inner.find((item) => QUALIFIER.test(item.toLowerCase()));
  const base = clean(head);
  const names = [qualifier ? `${qualifier.toLowerCase()} ${base}` : base, ...inner.filter((item) => !QUALIFIER.test(item.toLowerCase())).map(clean)];
  return [...new Set(names.filter((item) => item.length > 1))];
}

/**
 * Написания нашей точки селения (запись home_villages): «Слае, Тибсли» → слае, тибсли; скобки — пояснение
 * («Джинат (Нар)» — это Джинат), кроме «Закинское ущелье (Кесатикау)», где в скобках само селение.
 */
function pointVariants(value: string) {
  const { names } = splitHomeVillages(value);
  if (/ущелье/i.test(value.replace(/\([^)]*\)/g, ""))) return [...value.matchAll(/\(([^)]*)\)/g)].map((match) => clean(match[1] ?? "")).filter((item) => item.length > 1);
  return [...new Set(names.map(clean).filter((item) => item.length > 1))];
}

/** Похожее написание: одна буква разницы, для длинных названий (от 7 букв) — две. */
const similar = (a: string, b: string) => a === b || levenshtein(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : 1);

function km(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const dy = (a.latitude - b.latitude) * 111.2;
  const dx = (a.longitude - b.longitude) * 111.2 * Math.cos((((a.latitude + b.latitude) / 2) * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/**
 * То же село: одно из написаний совпадает (в пределах 15 км — одноимённые сёла бывают в разных ущельях),
 * или точки ближе 1 км и названия похожи. Близкие точки с разными названиями — соседние сёла, не дубли.
 */
export function sameVillage(village: AbandonedVillage, name: string, center: { latitude: number; longitude: number } | null) {
  const near = center ? km({ latitude: village.lat, longitude: village.lng }, center) : null;
  const ours = pointVariants(name);
  const theirs = abandonedVariants(village.name);
  // Точка записи из нескольких сёл («Дагом и Цамад») стоит у одного из них — по названию её не помечаем.
  if (ours.length === 1 && theirs.some((item) => ours.includes(item)) && (near === null || near < 15)) return true;
  return near !== null && near < 1 && theirs.some((a) => ours.some((b) => similar(a, b)));
}

/** Точки ближе 1 км, но с разными названиями: оставлены отдельно (для отчёта). */
export function nearButDifferent(village: AbandonedVillage, name: string, center: { latitude: number; longitude: number } | null) {
  return center !== null && km({ latitude: village.lat, longitude: village.lng }, center) < 1 && !sameVillage(village, name, center);
}

/**
 * Покинутые сёла и уже стоящие точки селений: совпавшее село не получает второй точки — существующая
 * помечается покинутой (byPoint), остальные покинутые сёла ставятся отдельно (standalone).
 */
export function matchAbandoned<P extends { id: string; city: string | null; latitude: number | null; longitude: number | null }>(points: readonly P[], villages: readonly AbandonedVillage[]) {
  const byPoint = new Map<string, AbandonedVillage>();
  const standalone: AbandonedVillage[] = [];
  for (const village of villages) {
    const point = points.find(
      (item) => !byPoint.has(item.id) && item.latitude !== null && item.longitude !== null && sameVillage(village, item.city ?? "", { latitude: item.latitude, longitude: item.longitude }),
    );
    if (point) byPoint.set(point.id, village);
    else standalone.push(village);
  }
  return { byPoint, standalone };
}

/** Покинутое село для родового селения фамилии; без координат — только если название однозначно. */
export function abandonedFor(villages: readonly AbandonedVillage[], name: string, center: { latitude: number; longitude: number } | null) {
  if (center) return villages.find((village) => sameVillage(village, name, center)) ?? null;
  const same = villages.filter((village) => abandonedVariants(village.name).some((item) => pointVariants(name).includes(item)));
  return same.length === 1 ? same[0]! : null;
}
