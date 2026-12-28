import { CENSUS_HEADINGS } from "./family-villages";
import { splitHomeVillages } from "@/data/village-places";
import { homeLabel } from "./villages";

/** Строка public_catalog_summary: сёла фамилии (с переписями) и опубликованные факты из книг. */
export type CatalogSummaryRow = {
  family_id: string;
  villages: { name: string; qualifier: string | null; dvory: number }[];
  fact_count: number;
  list_count: number;
  first_fact: string | null;
};

export const NO_DATA = "Пока нет данных. Дополните историю";
/** Сколько сёл в строке каталога, остальные числом. */
const MAX_VILLAGES = 4;

const key = (s: string) => s.replace(/\s*[(—–].*$/, "").trim().toLowerCase().replace(/ё/g, "е");

function plural(n: number, one: string, few: string, many: string) {
  const a = n % 100, b = n % 10;
  if (a >= 11 && a <= 14) return many;
  return b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}

/**
 * Уточнения тёзок в таблице сёл местами записаны сокращением («алагир»): в каталоге полное название ущелья.
 * «дзуарикауск» ущелья не называет: у этого села уточнения нет, второе Дзуарикау подписано своим ущельем.
 */
const QUALIFIERS: Record<string, string | null> = {
  "алагир": "Алагирское ущелье",
  "куртатин": "Куртатинское ущелье",
  "ардонск": "Ардонское ущелье",
  "геналдонск": "Геналдонское ущелье",
  "трусов": "Трусовское ущелье",
  "дигорск": "Дигорское ущелье",
  "южная осетия": "Южная Осетия",
  "дзуарикауск": null,
};
export function qualifierLabel(q: string | null) {
  if (!q) return null;
  const key = q.trim().toLowerCase();
  return key in QUALIFIERS ? QUALIFIERS[key]! : q;
}

/** Длинный пересказ обрезается по слову: в каталоге одна-две строки, полностью на странице фамилии. */
const MAX_FACT = 140;
export function shorten(text: string) {
  if (text.length <= MAX_FACT) return text;
  const cut = text.slice(0, MAX_FACT);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 60 ? cut.lastIndexOf(" ") : MAX_FACT).replace(/[\s,;:.]+$/, "")}…`;
}

/** Сёла строки: сначала родовые сёла фамилии, потом сёла из таблиц и переписей по убыванию дворов, без повторов. */
export function catalogVillages(homeVillages: readonly string[], summary: CatalogSummaryRow | undefined) {
  const names = homeVillages.map(homeLabel).filter(Boolean);
  const seen = new Set(homeVillages.flatMap((h) => splitHomeVillages(homeLabel(h)).names.map(key)));
  for (const v of summary?.villages ?? []) {
    // Заголовки разделов переписи 1863 года («Генерала Туганова»), а не сёла.
    if (CENSUS_HEADINGS.has(v.name) || seen.has(key(v.name))) continue;
    seen.add(key(v.name));
    // У тёзок уточнение (ущелье), иначе одно название, как у родовых сёл.
    const q = qualifierLabel(v.qualifier);
    names.push(q ? `${v.name} (${q})` : v.name);
  }
  return names;
}

/**
 * Строка фамилии в каталоге (решение владельца 28.12.2026). «Пока нет данных» только если нет ни одного села,
 * включая переписи, и ни одного опубликованного факта. Без сёл: первый факт о происхождении или переселении
 * (пересказ проверенного факта, не шире цитаты), иначе число фактов из книг.
 * summary === null: сводки нет (база без функции), строка по родовым сёлам, как раньше.
 */
export function catalogLine(homeVillages: readonly string[], summary: CatalogSummaryRow | undefined | null): string {
  if (summary === null) return homeVillages.map(homeLabel).join(" · ") || NO_DATA;
  const villages = catalogVillages(homeVillages, summary);
  if (villages.length) {
    const shown = villages.slice(0, MAX_VILLAGES).join(" · ");
    const rest = villages.length - MAX_VILLAGES;
    return rest > 0 ? `${shown} и ещё ${rest} ${plural(rest, "село", "села", "сёл")}` : shown;
  }
  if (!summary) return NO_DATA;
  if (summary.first_fact?.trim()) return shorten(summary.first_fact.trim());
  if (summary.fact_count > 0) return `${summary.fact_count} ${plural(summary.fact_count, "факт", "факта", "фактов")} из книг`;
  if (summary.list_count > 0) return "Есть в списках фамилий";
  return NO_DATA;
}
