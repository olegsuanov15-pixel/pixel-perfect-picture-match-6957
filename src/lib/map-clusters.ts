import { publicMarks, type FamilyRecord, type MarkRecord } from "./catalog-rules";

export type CityFamily = {
  id: string;
  name: string;
  slug: string;
  count: number;
  pointId: string | null;
};

export type CityCluster = {
  id: string;
  country: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  count: number;
  families: CityFamily[];
};

export function cityKey(country: string, city: string | null) {
  return `${country}||${city ?? ""}`;
}

export function clusterMapCities(marks: MarkRecord[], families: FamilyRecord[]): CityCluster[] {
  const byId = new Map(families.map((family) => [family.id, family]));
  const groups = new Map<
    string,
    {
      country: string;
      city: string | null;
      latitudes: number[];
      longitudes: number[];
      families: Map<string, { count: number; pointId: string | null }>;
    }
  >();

  for (const mark of publicMarks(marks)) {
    const family = byId.get(mark.family_id);
    if (!family) continue;
    const key = cityKey(mark.country, mark.city);
    let group = groups.get(key);
    if (!group) {
      group = { country: mark.country, city: mark.city, latitudes: [], longitudes: [], families: new Map() };
      groups.set(key, group);
    }
    if (mark.latitude !== null && mark.longitude !== null) {
      group.latitudes.push(mark.latitude);
      group.longitudes.push(mark.longitude);
    }
    const current = group.families.get(family.id);
    if (!current) group.families.set(family.id, { count: 1, pointId: mark.id });
    else {
      current.count += 1;
      current.pointId = null;
    }
  }

  return [...groups.entries()]
    .map(([id, group]) => {
      const cityFamilies = [...group.families.entries()]
        .map(([familyId, item]) => {
          const family = byId.get(familyId)!;
          return { id: family.id, name: family.name, slug: family.slug, count: item.count, pointId: item.pointId };
        })
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
      const count = cityFamilies.reduce((sum, family) => sum + family.count, 0);
      return {
        id,
        country: group.country,
        city: group.city,
        latitude: group.latitudes.length ? group.latitudes.reduce((sum, value) => sum + value, 0) / group.latitudes.length : null,
        longitude: group.longitudes.length ? group.longitudes.reduce((sum, value) => sum + value, 0) / group.longitudes.length : null,
        count,
        families: cityFamilies,
      };
    })
    .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country, "ru") || (a.city ?? "").localeCompare(b.city ?? "", "ru"));
}
