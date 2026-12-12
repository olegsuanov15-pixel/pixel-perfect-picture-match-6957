import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { matchesSurname, sourcedHistories, type FamilyRecord, type MarkRecord } from "./catalog-rules";
import { clusterMapCities, type CityCluster } from "./map-clusters";

const PAGE = 1000;
const MAX_ROWS = 200_000;
const SNAPSHOT_TTL_MS = 60_000;

type DetailRow = {
  family_id: string;
  home_villages: string[];
  region: string;
  progenitor: string;
  related_family_ids: string[];
  related_family_names: string[];
};

type CardRow = {
  id: string;
  family_id: string;
  type: string;
  title: string;
  summary: string;
  source_title: string;
  source_url: string;
  sort_order: number;
  status: string;
  origin: string;
};

export type PublicSnapshot = {
  families: FamilyRecord[];
  allFamilies: FamilyRecord[];
  details: DetailRow[];
  cards: CardRow[];
  cities: CityCluster[];
  participantCount: number;
  participantCounts: { family_id: string; participant_count: number }[];
};

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

async function readPages<T>(read: (from: number, to: number) => PromiseLike<PageResult<T>>) {
  const rows: T[] = [];
  for (let from = 0; rows.length < MAX_ROWS; from += PAGE) {
    const response = await read(from, from + PAGE - 1);
    if (response.error) throw new Error("Не удалось загрузить карту");
    const page = response.data ?? [];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

let cached: { at: number; data: PublicSnapshot } | null = null;
let pending: Promise<PublicSnapshot> | null = null;

export function clearPublicSnapshot() {
  cached = null;
}

async function buildSnapshot(): Promise<PublicSnapshot> {
  const { publicDatabase } = await import("./catalog.server");
  const db = publicDatabase();
  const [familyRows, aliasRows, detailRows, cardRows, pointRows, countRows, participantTotal] = await Promise.all([
    readPages<FamilyRecord>((from, to) => db.from("families").select("id,name,slug,aliases").order("id").range(from, to)),
    readPages<{ alias: string; family_id: string }>((from, to) => db.from("family_aliases").select("alias,family_id").order("alias").range(from, to)),
    readPages<DetailRow>((from, to) => db.from("family_details").select("family_id,home_villages,region,progenitor,related_family_ids,related_family_names").order("family_id").range(from, to)),
    readPages<CardRow>((from, to) => db.from("surname_cards").select("id,family_id,type,title,summary,source_title,source_url,sort_order,status,origin").eq("status", "published").order("id").range(from, to)),
    readPages<MarkRecord>((from, to) => db.rpc("public_map_points").order("id").range(from, to)),
    readPages<{ family_id: string; participant_count: number }>((from, to) => db.rpc("public_family_participant_counts").order("family_id").range(from, to)),
    db.rpc("public_participant_count"),
  ]);
  if (participantTotal.error) throw new Error("Не удалось загрузить карту");

  const aliases = new Map<string, string[]>();
  for (const row of aliasRows) {
    const list = aliases.get(row.family_id);
    if (list) list.push(row.alias);
    else aliases.set(row.family_id, [row.alias]);
  }
  const catalog = familyRows.map((family) => ({
    ...family,
    aliases: [...new Set([...(family.aliases ?? []), ...(aliases.get(family.id) ?? [])])],
  }));

  const visible = new Set<string>([
    ...pointRows.map((mark) => mark.family_id),
    ...detailRows.map((detail) => detail.family_id),
    ...cardRows.map((card) => card.family_id),
  ]);
  const families = catalog.filter((family) => visible.has(family.id)).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return {
    families,
    allFamilies: families,
    details: detailRows,
    cards: cardRows.sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, "ru")),
    cities: clusterMapCities(pointRows, families),
    participantCount: Number(participantTotal.data ?? 0),
    participantCounts: countRows.map((row) => ({ family_id: row.family_id, participant_count: Number(row.participant_count) })),
  };
}

export function loadPublicSnapshot() {
  if (cached && Date.now() - cached.at < SNAPSHOT_TTL_MS) return Promise.resolve(cached.data);
  if (!pending) {
    pending = buildSnapshot()
      .then((data) => {
        cached = { at: Date.now(), data };
        return data;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

export const getCatalog = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ q: z.string().max(150).default("") }).parse(input))
  .handler(async ({ data }) => {
    const snapshot = await loadPublicSnapshot();
    const families = snapshot.families.filter((family) => matchesSurname(family, data.q));
    return { ...snapshot, families, allFamilies: families };
  });

export const getFamily = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().regex(/^[\p{L}0-9-]+$/u).max(150) }).parse(input))
  .handler(async ({ data }) => {
    const { publicDatabase } = await import("./catalog.server");
    const snapshot = await loadPublicSnapshot();
    const needle = data.slug.toLocaleLowerCase("ru");
    const family = snapshot.families.find((item) => item.slug === data.slug)
      ?? snapshot.families.find((item) => item.name.toLocaleLowerCase("ru") === needle)
      ?? snapshot.families.find((item) => item.aliases.some((alias) => alias.toLocaleLowerCase("ru") === needle));
    if (!family) return null;
    const db = publicDatabase();
    const historyResponse = await db
      .from("family_histories")
      .select("id,title,body,published,family_history_sources(id,pages,history_sources(id,title,author_or_organization,url,publication_year,published))")
      .eq("family_id", family.id)
      .eq("published", true)
      .order("created_at");
    if (historyResponse.error) throw new Error("Не удалось загрузить источники");
    const details = snapshot.details.find((item) => item.family_id === family.id) ?? null;
    const relatedIds = new Set(details?.related_family_ids ?? []);
    const relatedNames = new Set((details?.related_family_names ?? []).map((name) => name.toLocaleLowerCase("ru")));
    const cities = snapshot.cities.flatMap((city) => {
      const own = city.families.find((item) => item.id === family.id);
      return own ? [{ id: city.id, country: city.country, city: city.city, latitude: city.latitude, longitude: city.longitude, count: own.count, pointId: own.pointId }] : [];
    });
    return {
      family,
      cards: snapshot.cards.filter((card) => card.family_id === family.id),
      details,
      related: snapshot.families.filter((item) => relatedIds.has(item.id) || relatedNames.has(item.name.toLocaleLowerCase("ru"))),
      histories: sourcedHistories(historyResponse.data ?? []),
      cities,
    };
  });
