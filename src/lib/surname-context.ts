import { familiesByKey } from "./monuments";
import { collectVillages, placeKey, type VillageSource } from "./villages";
import type { FamilyRecord } from "./catalog-rules";

// Keep canonical-name precedence and homonymous village disambiguation identical
// to the full catalogue. Only the derived public navigation data goes to the client.
export function buildSurnameContext(families: FamilyRecord[], details: VillageSource[]) {
  const keys = new Map<string, string[]>();
  for (const [key, family] of familiesByKey(families)) {
    const values = keys.get(family.id);
    if (values) values.push(key);
    else keys.set(family.id, [key]);
  }
  const byId = new Map(families.map((f) => [f.id, f.slug]));
  const places = new Map(details.map((d) => [d.family_id, d]));
  const records = collectVillages(families, details);
  const links = records.map(({ slug, name, region, raws }) => ({ slug, name, region, raws }));
  return (id: string, related: readonly { id: string }[], names: string[]) => {
    // Retain every homonym in the original order; gorge hints load on the client.
    const raw = new Set(names.map((name) => name.trim()));
    const wanted = new Set(names.map(placeKey));
    const treePlaces = related.flatMap((item) => {
      const row = places.get(item.id);
      const slug = byId.get(item.id);
      return row && slug
        ? [{ slug, home_villages: row.home_villages ?? [], region: row.region ?? "" }]
        : [];
    });
    return {
      treePlaces,
      monumentKeys: keys.get(id) ?? [],
      villageLinks: links.filter(
        (v) => wanted.has(placeKey(v.name)) || v.raws.some((r) => raw.has(r)),
      ),
      homeLinks: records
        .filter((v) => v.families.some((f) => f.id === id))
        .map((v) => ({ slug: v.slug, raws: v.raws })),
    };
  };
}
