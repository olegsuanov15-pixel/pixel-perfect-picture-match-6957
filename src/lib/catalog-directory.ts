import { familyKey } from "./family-normalization";
import type { FamilyRecord } from "./catalog-rules";

// Slugs are unique and already used as the public route key.
type Entry = [name: string, slug: string, aliases: string[], line: string, count: number];

export function directoryRows(
  families: FamilyRecord[],
  lines: Record<string, string>,
  counts: Map<string, number>,
) {
  return families
    .map(({ id, name, slug, aliases }): Entry => [
      name,
      slug,
      aliases,
      lines[id]!,
      counts.get(id) ?? 0,
    ])
    .sort((a, b) => a[0].localeCompare(b[0], "ru"));
}

export function filterDirectory(rows: Entry[], q: string, sort: "count" | "alphabet") {
  const key = familyKey(q);
  const hits = key
    ? rows.filter(
        ([name, , aliases]) =>
          familyKey(name).includes(key) || aliases.some((alias) => familyKey(alias).includes(key)),
      )
    : rows;
  // Stable sort preserves alphabetical order for equal counts.
  return sort === "count" ? [...hits].sort((a, b) => b[4] - a[4]) : hits;
}
