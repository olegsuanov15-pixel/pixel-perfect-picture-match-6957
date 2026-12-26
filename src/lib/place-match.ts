/**
 * Нечёткое распознавание страны и города в отметках (задание 26.12.2026).
 * Страна: ровно один уверенный вариант исправляется сам, остальное показывается модератору.
 * Город: только предложение исправления, решает модератор («было → предлагается»).
 */
import catalog from "@/data/place-catalog.json";
import { canonicalCountry, placeFold } from "./place-suggest";

type CityRow = { name: string; aliases?: string[] };
type CountryRow = { name: string; aliases: string[] };

const countries = catalog.countries as CountryRow[];
const cities = catalog.cities as Record<string, CityRow[]>;
const COUNTRY_NAMES = new Set(countries.map((country) => country.name));

/** Ключ для нечёткого сравнения: как placeFold, плюс без дефисов и повторов букв («Росссия» = «Россия»). */
export function matchKey(value: string) {
  return placeFold(value)
    .replace(/[-‐–—.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(\p{L})\1+/gu, "$1");
}

/** Расстояние Левенштейна; дальше max не считаем (возвращаем max + 1). */
export function levenshtein(a: string, b: string, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
      best = Math.min(best, current[j]!);
    }
    if (best > max) return max + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/** Сколько опечаток допускаем: короткие названия только точно, длинные до двух букв. */
function tolerance(key: string) {
  if (key.length <= 4) return 0;
  if (key.length <= 7) return 1;
  return 2;
}

type Scored = { name: string; distance: number };

function score<T extends { name: string; aliases?: string[] }>(
  key: string,
  rows: readonly T[],
  max: number,
) {
  const best = new Map<string, number>();
  for (const row of rows) {
    for (const variant of [row.name, ...(row.aliases ?? [])]) {
      const other = matchKey(variant);
      if (other.length < 3) continue;
      const distance = levenshtein(key, other, max);
      if (distance <= max && distance < (best.get(row.name) ?? Infinity))
        best.set(row.name, distance);
    }
  }
  return [...best]
    .map(([name, distance]): Scored => ({ name, distance }))
    .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name, "ru"));
}

export type CountryMatch =
  | { kind: "exact"; name: string }
  | { kind: "confident"; name: string; distance: number }
  | { kind: "unsure"; candidates: string[]; city?: string }
  | { kind: "none" };

/**
 * Страна из того, что написал участник.
 * exact — название или вариант из списка; confident — ровно один близкий вариант (исправляется сам);
 * unsure — несколько вариантов или лишние слова («Россия москва»), решает модератор; none — ничего похожего.
 */
export function matchCountry(value: string): CountryMatch {
  const trimmed = value.trim();
  if (!trimmed) return { kind: "none" };
  const canonical = canonicalCountry(trimmed);
  if (COUNTRY_NAMES.has(canonical)) return { kind: "exact", name: canonical };
  const key = matchKey(trimmed);
  // «Россия москва», «Южная Осетия, Цхинвал»: страна с городом в одном поле.
  const words = trimmed.split(/[\s,]+/).filter(Boolean);
  for (const country of countries) {
    for (const variant of [country.name, ...country.aliases]) {
      const head = matchKey(variant);
      const size = head.split(" ").length;
      if (
        head.length >= 3 &&
        words.length > size &&
        matchKey(words.slice(0, size).join(" ")) === head
      ) {
        return { kind: "unsure", candidates: [country.name], city: words.slice(size).join(" ") };
      }
    }
  }
  const allowed = tolerance(key);
  const scored = score(key, countries, allowed + 1);
  const best = scored[0];
  if (!best) return { kind: "none" };
  const second = scored[1];
  if (best.distance <= allowed && (!second || second.distance >= best.distance + 2))
    return { kind: "confident", name: best.name, distance: best.distance };
  return {
    kind: "unsure",
    candidates: scored
      .filter((row) => row.distance <= best.distance + 1)
      .slice(0, 3)
      .map((row) => row.name),
  };
}

/** Мусор вокруг названия: «пос. Дзау, Дзауский район, Южная Осетия» → «Дзау». */
export function cleanCity(value: string) {
  const first = value.split(/[,;(]/)[0] ?? "";
  // «С.Чикола»: сокращение без пробела.
  return first
    .replace(
      /^\s*(г|гор|город|пос|пгт|п|с|село|сел|ст|станица|аул|деревня|д|поселок|посёлок)\.?\s+/iu,
      "",
    )
    .replace(/\s+(город|г\.?)$/iu, "")
    .replace(/^(с|г|п)\.(?=\S)/iu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cityIndex(country: string) {
  return cities[canonicalCountry(country)] ?? [];
}

function exactCity(list: readonly CityRow[], value: string) {
  const key = placeFold(value);
  return (
    list.find((row) => [row.name, ...(row.aliases ?? [])].some((name) => placeFold(name) === key))
      ?.name ?? null
  );
}

export type CityFix = {
  /** Что предлагается вместо написанного. */
  city: string;
  /** Другая страна, если город нашёлся только там («Южная Осетия, Москва» → Россия). */
  country?: string;
  /** Почему предложено: опечатка, лишние слова, другая страна, несколько мест в одной строке. */
  reason: "typo" | "extra" | "country" | "several";
};

/**
 * Предложение исправить город для модератора. null — город уже из справочника или ничего уверенного нет.
 * Само ничего не меняет: исходный текст участника остаётся, пока модератор не нажмёт «Принять исправление».
 */
export function suggestCityFix(country: string, city: string | null | undefined): CityFix | null {
  const raw = (city ?? "").trim();
  if (!raw) return null;
  const list = cityIndex(country);
  if (exactCity(list, raw)) return null;
  const cleaned = cleanCity(raw);
  const several = /[,;]/.test(raw) && raw.split(/[,;]/).filter((part) => part.trim()).length > 1;
  if (cleaned && cleaned !== raw) {
    const hit = exactCity(list, cleaned);
    if (hit) return { city: hit, reason: several && !hasRegionWords(raw) ? "several" : "extra" };
  }
  const key = matchKey(cleaned || raw);
  if (key.length >= 4) {
    const allowed = Math.max(1, tolerance(key));
    const scored = score(key, list, allowed);
    const best = scored[0];
    const second = scored[1];
    if (best && (!second || second.distance > best.distance))
      return { city: best.name, reason: "typo" };
  }
  // Город есть только в одной другой стране.
  // Город есть только в одной другой стране; если в нескольких и среди них Россия, предлагаем Россию
  // («Южная Осетия, Москва»: Москва есть и в США, но здесь почти наверняка российская).
  const found = Object.keys(cities).filter(
    (other) => other !== canonicalCountry(country) && exactCity(cities[other]!, cleaned || raw),
  );
  const elsewhere = found.length > 1 && found.includes("Россия") ? ["Россия"] : found;
  if (elsewhere.length === 1)
    return {
      city: exactCity(cities[elsewhere[0]!]!, cleaned || raw)!,
      country: elsewhere[0]!,
      reason: "country",
    };
  return null;
}

/** «Дзауский район, Южная Осетия»: район и страна после названия не считаются вторым местом. */
function hasRegionWords(value: string) {
  return value
    .split(/[,;]/)
    .slice(1)
    .every((part) => /район|область|край|республика|осетия|алания|округ|штат|state/i.test(part));
}
