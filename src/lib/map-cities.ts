import type { MarkRecord } from "./catalog-rules";

export type CityFamily = {
  id: string;
  name: string;
  slug: string;
  count: number;
  pointId?: string;
};

/** Один город на карте. В базе по-прежнему лежат все отметки, посетителю уходит город и число. */
export type MapCity = {
  id: string;
  country: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  count: number;
  families: CityFamily[];
};

type NamedFamily = { id: string; name: string; slug: string };

/**
 * Склеивает одобренные отметки в города. Если в городе ровно одна отметка, id остаётся её id,
 * чтобы старая ссылка и кнопка «написать» открывали того же человека.
 */
export function groupMapCities(
  marks: readonly MarkRecord[],
  familyOf: (id: string) => NamedFamily | undefined,
): MapCity[] {
  type Bucket = {
    country: string;
    city: string | null;
    count: number;
    latitude: number;
    longitude: number;
    located: number;
    onlyId?: string;
    families: Map<string, { name: string; slug: string; count: number; onlyId?: string }>;
  };
  const groups = new Map<string, Bucket>();
  for (const mark of marks) {
    if (mark.status !== "approved" || !mark.consent_to_publish) continue;
    const family = familyOf(mark.family_id);
    if (!family) continue;
    const key = `${mark.country}\u0000${mark.city ?? ""}`;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        country: mark.country,
        city: mark.city,
        count: 0,
        latitude: 0,
        longitude: 0,
        located: 0,
        families: new Map(),
      };
      groups.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count === 1) bucket.onlyId = mark.id;
    else delete bucket.onlyId;
    if (mark.latitude != null && mark.longitude != null) {
      bucket.latitude += mark.latitude;
      bucket.longitude += mark.longitude;
      bucket.located += 1;
    }
    const row = bucket.families.get(family.id) ?? { name: family.name, slug: family.slug, count: 0 };
    row.count += 1;
    if (row.count === 1) row.onlyId = mark.id;
    else delete row.onlyId;
    bucket.families.set(family.id, row);
  }
  return [...groups.values()]
    .map((bucket) => {
      const families = [...bucket.families.entries()]
        .map(([id, row]) => ({
          id,
          name: row.name,
          slug: row.slug,
          count: row.count,
          ...(row.onlyId ? { pointId: row.onlyId } : {}),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "ru"));
      return {
        id: bucket.onlyId ?? `city:${encodeURIComponent(bucket.country)}:${encodeURIComponent(bucket.city ?? "")}`,
        country: bucket.country,
        city: bucket.city,
        latitude: bucket.located ? bucket.latitude / bucket.located : null,
        longitude: bucket.located ? bucket.longitude / bucket.located : null,
        count: bucket.count,
        families,
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.country.localeCompare(b.country, "ru") ||
        (a.city ?? "").localeCompare(b.city ?? "", "ru"),
    );
}

export type CityFamilyRow = {
  country: string;
  city: string | null;
  family_id: string;
  mark_count: number;
  point_id: string | null;
  latitude: number | null;
  longitude: number | null;
  city_mark_count: number;
  city_point_id: string | null;
};

/** Города из ответа базы: одна строка уже означает фамилию в городе, а не отдельного человека. */
export function citiesFromFamilyRows(
  rows: readonly CityFamilyRow[],
  familyOf: (id: string) => NamedFamily | undefined,
): MapCity[] {
  type Bucket = {
    country: string;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    families: MapCity["families"];
  };
  const groups = new Map<string, Bucket>();
  for (const row of rows) {
    const family = familyOf(row.family_id);
    if (!family) continue;
    const key = `${row.country}\u0000${row.city ?? ""}`;
    const bucket = groups.get(key) ?? {
      country: row.country,
      city: row.city,
      latitude: row.latitude,
      longitude: row.longitude,
      families: [],
    };
    bucket.families.push({
      id: family.id,
      name: family.name,
      slug: family.slug,
      count: Number(row.mark_count),
      ...(row.point_id ? { pointId: row.point_id } : {}),
    });
    groups.set(key, bucket);
  }
  return [...groups.values()]
    .map((bucket) => {
      const families = [...bucket.families].sort((a, b) => a.name.localeCompare(b.name, "ru"));
      const count = families.reduce((sum, family) => sum + family.count, 0);
      const only = count === 1 ? families.find((family) => family.pointId)?.pointId : undefined;
      return {
        id: only ?? `city:${encodeURIComponent(bucket.country)}:${encodeURIComponent(bucket.city ?? "")}`,
        country: bucket.country,
        city: bucket.city,
        latitude: bucket.latitude,
        longitude: bucket.longitude,
        count,
        families,
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.country.localeCompare(b.country, "ru") ||
        (a.city ?? "").localeCompare(b.city ?? "", "ru"),
    );
}

export function markCountsFromRows(rows: readonly CityFamilyRow[]) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.family_id, (counts.get(row.family_id) ?? 0) + Number(row.mark_count));
  return [...counts.entries()].map(([family_id, count]) => ({ family_id, count }));
}

export function markCountsByFamily(marks: readonly MarkRecord[]) {
  const counts = new Map<string, number>();
  for (const mark of marks) {
    if (mark.status !== "approved" || !mark.consent_to_publish) continue;
    counts.set(mark.family_id, (counts.get(mark.family_id) ?? 0) + 1);
  }
  return [...counts.entries()].map(([family_id, count]) => ({ family_id, count }));
}
