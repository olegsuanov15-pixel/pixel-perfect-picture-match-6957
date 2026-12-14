import { familyKey } from "./family-normalization";

/** Строка family_aliases с источником. */
export type Spelling = { alias: string; source: string | null };
export type SpellingKind = "ossetian" | "georgian" | "other";
export type SpellingGroup = { kind: SpellingKind; source: string; forms: string[] };

export const SPELLING_LABEL: Record<SpellingKind, string> = {
  ossetian: "Осетинская форма",
  georgian: "Грузинская форма",
  other: "Другие написания",
};

const GEORGIAN = /(швили|дзе|ели|ули|ури|иани)$/;

function kindOf(form: string, source: string): SpellingKind {
  if (/\(осет\.\)/.test(source) || /æ/i.test(form) || /тæ$/.test(form)) return "ossetian";
  if (/\(груз\.\)/.test(source) || GEORGIAN.test(form)) return "georgian";
  return "other";
}

/** Подпись источника для людей: без служебных пометок записи. */
export function spellingSource(raw: string) {
  const asir = raw.match(/^АС-ИР\s+(\d{4}),\s*(№[\d/№]+)/);
  if (asir) return `Реестр осетинских фамильных имён (АС-ИР), ${asir[1]}, ${asir[2]}`;
  return raw.replace(/^написание:\s*/, "").replace(/;\s*склеено.*$/, "").trim();
}

/**
 * Написания фамилии по видам, у каждой группы один источник. Латиница (адреса, английские формы) и
 * само название фамилии не показываются. Порядок: осетинская, грузинская, другие.
 */
export function spellings(name: string, rows: Spelling[]): SpellingGroup[] {
  const own = familyKey(name);
  const groups = new Map<string, SpellingGroup>();
  const seen = new Set<string>();
  for (const row of rows) {
    const form = row.alias.trim();
    if (!row.source || /[a-z]/i.test(form) || familyKey(form) === own || seen.has(form)) continue;
    seen.add(form);
    const kind = kindOf(form, row.source);
    const source = spellingSource(row.source);
    const id = `${kind}|${source}`;
    const group = groups.get(id) ?? { kind, source, forms: [] };
    group.forms.push(form);
    groups.set(id, group);
  }
  const order: SpellingKind[] = ["ossetian", "georgian", "other"];
  return [...groups.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.source.localeCompare(b.source, "ru"));
}
