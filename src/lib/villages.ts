export type VillageFamily = { id: string; name: string; slug: string };
export type VillageSource = {
  family_id: string;
  home_villages: string[] | null;
  region: string | null;
  /** Источники родовых сёл (family_details.home_village_sources): note — пометка к селу у этой фамилии. */
  home_village_sources?: unknown;
};
export type VillageRecord = {
  slug: string;
  name: string;
  region: string;
  families: VillageFamily[];
};

export function placeKey(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ");
}

export function slugPart(value: string) {
  return placeKey(value)
    .replace(/[^0-9a-zа-я-]+/gi, "-")
    .replace(/^-|-$/g, "");
}

export function collectVillages(families: VillageFamily[], details: VillageSource[]): VillageRecord[] {
  const byId = new Map(families.map((family) => [family.id, family]));
  const groups = new Map<string, VillageRecord>();
  for (const row of details) {
    const family = byId.get(row.family_id);
    if (!family) continue;
    const region = row.region?.trim() ?? "";
    for (const raw of row.home_villages ?? []) {
      const name = raw.trim();
      if (!name) continue;
      const key = `${placeKey(name)}|${placeKey(region)}`;
      const existing = groups.get(key);
      if (existing) {
        if (!existing.families.some((item) => item.id === family.id)) existing.families.push(family);
      } else {
        groups.set(key, { slug: "", name, region, families: [family] });
      }
    }
  }
  const used = new Set<string>();
  const villages = [...groups.values()].sort(
    (a, b) => a.name.localeCompare(b.name, "ru") || a.region.localeCompare(b.region, "ru"),
  );
  for (const village of villages) {
    let slug = slugPart(village.name) || "selenie";
    if (used.has(slug)) slug = `${slug}-${slugPart(village.region) || "mesto"}`;
    let copy = 2;
    while (used.has(slug)) {
      slug = `${slugPart(village.name) || "selenie"}-${copy}`;
      copy += 1;
    }
    used.add(slug);
    village.slug = slug;
  }
  return villages;
}

export function findVillage(villages: VillageRecord[], slug: string) {
  return villages.find((village) => village.slug === slug) ?? null;
}

export function villageByName(villages: VillageRecord[], name: string, region = "") {
  const key = placeKey(name);
  const regionKey = placeKey(region);
  return (
    villages.find((village) => placeKey(village.name) === key && (!regionKey || placeKey(village.region) === regionKey)) ??
    villages.find((village) => placeKey(village.name) === key) ??
    null
  );
}
