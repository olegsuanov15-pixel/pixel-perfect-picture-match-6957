import { allRows } from "./all-rows";
import type { LineageAncestor, LineageClaim, LineageFamily } from "./lineage";

/**
 * Родословная одной фамилии. Берём только связи, которые до неё дотягиваются
 * (фамилия — предок — другая фамилия), и имена только этих фамилий и предков.
 * Чужой род в страницу не попадает, а дерево строится из того же набора, что и раньше.
 */
const CLAIMS =
  "id,relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,source_card_id,source_document_id,quote,page,reason";
const CHUNK = 40;
const MAX_ROUNDS = 64;

type ClaimQuery = {
  eq: (column: string, value: string) => {
    or: (filters: string) => {
      order: (column: string) => {
        range: (from: number, to: number) => PromiseLike<{ data: LineageClaim[] | null; error: { message: string } | null }>;
      };
    };
  };
};

type IdQuery = {
  in: (column: string, values: string[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
};

export type LineageDb = {
  from: (table: string) => { select: (columns: string) => ClaimQuery & IdQuery };
};

function chunks(ids: string[]) {
  const out: string[][] = [];
  for (let index = 0; index < ids.length; index += CHUNK) out.push(ids.slice(index, index + CHUNK));
  return out;
}

/** Связи, в которых участвует хотя бы один из переданных id, по двум колонкам. */
export async function claimsTouching(db: LineageDb, left: string, right: string, ids: string[]) {
  const rows: LineageClaim[] = [];
  for (const chunk of chunks(ids)) {
    const list = chunk.join(",");
    const page = await allRows<LineageClaim>((from, to) =>
      db.from("lineage_claims").select(CLAIMS).eq("status", "approved").or(`${left}.in.(${list}),${right}.in.(${list})`).order("id").range(from, to),
    );
    if (page.error) throw new Error(page.error.message);
    rows.push(...page.data);
  }
  return rows;
}

async function rowsById<T extends { id: string }>(db: LineageDb, table: string, columns: string, ids: string[]) {
  const rows: T[] = [];
  for (const chunk of chunks(ids)) {
    const page = await db.from(table).select(columns).in("id", chunk);
    if (page.error) throw new Error(page.error.message);
    rows.push(...((page.data ?? []) as T[]));
  }
  return rows;
}

/**
 * Обход родства от одной фамилии. Каждый шаг добавляет новые фамилии и предков,
 * пока круг не замкнётся. Порядок связей — по id, как при полном чтении.
 */
export async function collectLineageNeighborhood(
  familyId: string,
  fetchClaims: (families: string[], ancestors: string[]) => Promise<LineageClaim[]>,
) {
  const claims = new Map<string, LineageClaim>();
  const families = new Set([familyId]);
  const ancestors = new Set<string>();
  const doneFamilies = new Set<string>();
  const doneAncestors = new Set<string>();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const familyBatch = [...families].filter((id) => !doneFamilies.has(id));
    const ancestorBatch = [...ancestors].filter((id) => !doneAncestors.has(id));
    if (!familyBatch.length && !ancestorBatch.length) {
      return {
        claims: [...claims.values()].sort((a, b) => a.id.localeCompare(b.id)),
        familyIds: [...families],
        ancestorIds: [...ancestors],
      };
    }
    for (const id of familyBatch) doneFamilies.add(id);
    for (const id of ancestorBatch) doneAncestors.add(id);
    for (const claim of await fetchClaims(familyBatch, ancestorBatch)) {
      claims.set(claim.id, claim);
      if (claim.subject_family_id) families.add(claim.subject_family_id);
      if (claim.object_family_id) families.add(claim.object_family_id);
      if (claim.subject_ancestor_id) ancestors.add(claim.subject_ancestor_id);
      if (claim.object_ancestor_id) ancestors.add(claim.object_ancestor_id);
    }
  }
  throw new Error("Слишком большая родословная");
}

export async function loadLineageBundle(db: LineageDb, familyId: string, index?: ReturnType<typeof indexPublicClaims>) {
  const neighborhood = index ? await index(familyId) : await collectLineageNeighborhood(familyId, async (familyIds, ancestorIds) => {
    const [byFamily, byAncestor] = await Promise.all([
      familyIds.length ? claimsTouching(db, "subject_family_id", "object_family_id", familyIds) : [],
      ancestorIds.length ? claimsTouching(db, "subject_ancestor_id", "object_ancestor_id", ancestorIds) : [],
    ]);
    return [...byFamily, ...byAncestor];
  });
  const [families, ancestors] = await Promise.all([
    rowsById<LineageFamily>(db, "families", "id,name,slug,aliases,is_stub", neighborhood.familyIds),
    rowsById<LineageAncestor>(db, "ancestors", "id,name,village", neighborhood.ancestorIds),
  ]);
  families.sort((a, b) => a.name.localeCompare(b.name, "ru") || a.id.localeCompare(b.id));
  return { claims: neighborhood.claims, families, ancestors };
}

// Server-only index over rows visible to the anonymous public client.
// Keep ancestor and family namespaces distinct even when UUIDs coincide.
export function indexPublicClaims(rows: LineageClaim[]) {
  const edges = new Map<string, LineageClaim[]>();
  function add(key: string, row: LineageClaim) {
    const list = edges.get(key);
    if (list) list.push(row);
    else edges.set(key, [row]);
  }
  for (const row of rows) {
    if (row.subject_family_id) add("f" + row.subject_family_id, row);
    if (row.object_family_id) add("f" + row.object_family_id, row);
    if (row.subject_ancestor_id) add("a" + row.subject_ancestor_id, row);
    if (row.object_ancestor_id) add("a" + row.object_ancestor_id, row);
  }
  return (familyId: string) => collectLineageNeighborhood(familyId, async (families, ancestors) => [
    ...families.flatMap(id => edges.get("f" + id) ?? []),
    ...ancestors.flatMap(id => edges.get("a" + id) ?? []),
  ]);
}

export async function readPublicClaims() {
  const { publicDatabase } = await import("./catalog.server");
  const db = publicDatabase();
  const result = await allRows<LineageClaim>((from, to) =>
    db.from("lineage_claims").select(CLAIMS).eq("status", "approved").order("id").range(from, to),
    10000,
  );
  if (result.error) throw new Error(result.error.message);
  return indexPublicClaims(result.data);
}
