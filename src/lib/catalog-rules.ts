export type FamilyRecord = { id: string; name: string; slug: string; aliases: string[] };
export type MarkRecord = {
  id: string;
  family_id: string;
  country: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  consent_to_publish: boolean;
};
import { familyKey } from './family-normalization';
export const normalizeSurname = familyKey;
export function matchesSurname(family: FamilyRecord, query: string) {
  const normalized = normalizeSurname(query);
  return [family.name, ...family.aliases].some((name) =>
    normalizeSurname(name).includes(normalized),
  );
}
export function publicMarks<T extends MarkRecord>(marks: T[]) {
  return marks.filter((mark) => mark.status === "approved" && mark.consent_to_publish);
}
export function sourcedHistories<
  T extends {
    published: boolean;
    family_history_sources: { history_sources: { published: boolean } | null }[];
  },
>(histories: T[]) {
  return histories.filter(
    (history) =>
      history.published &&
      history.family_history_sources.some((citation) => citation.history_sources?.published),
  );
}

/**
 * Surnames from the catalogue for the search box: the exact surname first, then names that start
 * with the query, then the rest that contain it. «Суанов», «суановы» and «Suanov» all find «Суановы».
 */
export function surnameSuggestions<T extends FamilyRecord>(families: T[], query: string, limit = 6): T[] {
  const key = normalizeSurname(query);
  const raw = query.trim().toLowerCase().replace(/ё/g, "е");
  if (raw.length < 2) return [];
  const rank = (family: T) => {
    const names = [family.name, ...family.aliases].map(normalizeSurname);
    if (names.includes(key)) return 0;
    if (names.some((name) => name.startsWith(raw) || name.startsWith(key))) return 1;
    if (names.some((name) => name.includes(raw) || name.includes(key))) return 2;
    return 3;
  };
  return families
    .map((family) => ({ family, rank: rank(family) }))
    .filter((item) => item.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.family.name.localeCompare(b.family.name, "ru"))
    .slice(0, limit)
    .map((item) => item.family);
}
