/**
 * Sourced lineage: a family descends from at most one parent family, and only
 * links backed by a published source card are shown. Related surnames without a
 * sourced link are never placed in the tree, so nothing is inferred.
 */
export type LineageLink = {
  family_id: string;
  parent_family_id: string | null;
  parent_source_card_id: string | null;
};
export type LineageFamily = { id: string; name: string; slug: string };
export type LineageNode = { id: string; name: string; slug: string; children: LineageNode[] };
export type Lineage = { ancestors: LineageFamily[]; descendants: LineageNode[] };

const MAX_DEPTH = 6;

export function buildLineage(
  familyId: string,
  links: LineageLink[],
  families: LineageFamily[],
  publishedCardIds: Set<string>,
): Lineage {
  const byId = new Map(families.map((family) => [family.id, family]));
  const sourced = links.filter(
    (link) =>
      link.parent_family_id &&
      link.parent_source_card_id &&
      publishedCardIds.has(link.parent_source_card_id) &&
      byId.has(link.family_id) &&
      byId.has(link.parent_family_id),
  );
  const parentOf = new Map(sourced.map((link) => [link.family_id, link.parent_family_id as string]));
  const childrenOf = new Map<string, string[]>();
  for (const link of sourced) {
    const parent = link.parent_family_id as string;
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), link.family_id]);
  }

  const ancestors: LineageFamily[] = [];
  const seen = new Set([familyId]);
  let current = parentOf.get(familyId);
  while (current && !seen.has(current) && ancestors.length < MAX_DEPTH) {
    seen.add(current);
    ancestors.unshift(byId.get(current) as LineageFamily);
    current = parentOf.get(current);
  }

  const grow = (id: string, depth: number, path: Set<string>): LineageNode[] => {
    if (depth >= MAX_DEPTH) return [];
    return (childrenOf.get(id) ?? [])
      .filter((child) => !path.has(child))
      .map((child) => byId.get(child) as LineageFamily)
      .sort((a, b) => a.name.localeCompare(b.name, "ru"))
      .map((child) => ({ ...child, children: grow(child.id, depth + 1, new Set([...path, child.id])) }));
  };

  return { ancestors, descendants: grow(familyId, 0, new Set([familyId])) };
}

/** Every family that already appears in the sourced tree. */
export function lineageNames(lineage: Lineage): Set<string> {
  const names = new Set(lineage.ancestors.map((family) => family.name));
  const walk = (nodes: LineageNode[]) => {
    for (const node of nodes) {
      names.add(node.name);
      walk(node.children);
    }
  };
  walk(lineage.descendants);
  return names;
}
