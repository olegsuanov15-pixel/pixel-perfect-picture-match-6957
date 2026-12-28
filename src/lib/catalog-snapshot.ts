import type { Json } from "@/integrations/supabase/types";
import { allRows } from "./all-rows";
import type { CatalogSummaryRow } from "./catalog-line";
import { markCountsFromRows, type CityFamilyRow } from "./map-cities";

/** Запас на одной копии сервера. Общий ответ посетителям держит край хостинга (public-cache), минуту. */
const FRESH_MS = 60_000;
/** Два миллиона строк: дальше это уже не «прочитать всё в память», а ответ базы по городам. */
const MAX_ROWS = 2_000_000;

type FamilyRow = { id: string; name: string; slug: string; aliases: string[] };
type DetailRow = {
  family_id: string;
  home_villages: string[];
  home_village_sources: Json;
  region: string;
  progenitor: string;
};
type CardRow = {
  id: string;
  family_id: string;
  title: string;
  summary: string;
  type: string;
  sort_order: number;
  source_title: string;
  source_url: string;
};
type CountRow = { family_id: string; participant_count: number };

export type CatalogSnapshot = {
  families: FamilyRow[];
  details: DetailRow[];
  cards: CardRow[];
  cityRows: CityFamilyRow[];
  markCounts: { family_id: string; count: number }[];
  participantCount: number;
  participantCounts: CountRow[];
};

let cached: { at: number; value: CatalogSnapshot } | null = null;
let loading: Promise<CatalogSnapshot> | null = null;

type Slot<T> = { current: { at: number; value: T } | null; pending: Promise<T> | null };
const familiesSlot: Slot<CatalogSnapshot["families"]> = { current: null, pending: null };
const detailsSlot: Slot<CatalogSnapshot["details"]> = { current: null, pending: null };
const summarySlot: Slot<CatalogSummaryRow[] | null> = { current: null, pending: null };
const cardsSlot: Slot<CatalogSnapshot["cards"]> = { current: null, pending: null };
const cardIdsSlot: Slot<string[]> = { current: null, pending: null };
const worldCitiesSlot: Slot<CityFamilyRow[]> = { current: null, pending: null };
const participantsSlot: Slot<Pick<CatalogSnapshot, "participantCount" | "participantCounts">> = { current: null, pending: null };

async function readSlot<T>(slot: Slot<T>, read: () => Promise<T>) {
  if (slot.current && Date.now() - slot.current.at < FRESH_MS) return slot.current.value;
  if (!slot.pending) {
    slot.pending = read().finally(() => {
      slot.pending = null;
    });
  }
  const value = await slot.pending;
  slot.current = { at: Date.now(), value };
  return value;
}

type CityBuilder = {
  order: (column: string, options?: { nullsFirst?: boolean }) => CityBuilder;
  range: (from: number, to: number) => PromiseLike<{ data: CityFamilyRow[] | null; error: { message: string } | null }>;
};

/** Города карты из базы. Без фамилии — весь мир, иначе только эта фамилия. */
export async function loadCityRows(familyId?: string) {
  const { publicDatabase } = await import("./catalog.server");
  const db = publicDatabase() as unknown as { rpc: (fn: string, args?: { _family_id: string }) => CityBuilder };
  const rows = await allRows((from, to) => {
    const query = familyId ? db.rpc("public_map_city_families", { _family_id: familyId }) : db.rpc("public_map_city_families");
    return query.order("country").order("city", { nullsFirst: true }).order("family_id").range(from, to);
  }, MAX_ROWS);
  if (rows.error) throw new Error(rows.error.message);
  return rows.data.map((row) => ({
    country: row.country,
    city: row.city ?? null,
    family_id: row.family_id,
    mark_count: Number(row.mark_count),
    point_id: row.point_id ?? null,
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    city_mark_count: Number(row.city_mark_count),
    city_point_id: row.city_point_id ?? null,
  }));
}

export function clearCatalogSnapshot() {
  cached = null;
  familiesSlot.current = null;
  detailsSlot.current = null;
  summarySlot.current = null;
  cardsSlot.current = null;
  cardIdsSlot.current = null;
  worldCitiesSlot.current = null;
  participantsSlot.current = null;
}

/** Фамилии без городов и без текстов карточек. */
export function loadFamilies() {
  return readSlot(familiesSlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const [families, aliases] = await Promise.all([
      allRows((from, to) => db.from("families").select("id,name,slug,aliases").order("name").order("id").range(from, to), MAX_ROWS),
      allRows((from, to) => db.from("family_aliases").select("alias,family_id").order("alias").order("family_id").range(from, to), MAX_ROWS),
    ]);
    if (families.error) throw new Error(families.error.message);
    if (aliases.error) throw new Error("Не удалось загрузить варианты фамилий");
    const byFamily = new Map<string, string[]>();
    for (const alias of aliases.data) {
      const list = byFamily.get(alias.family_id);
      if (list) list.push(alias.alias);
      else byFamily.set(alias.family_id, [alias.alias]);
    }
    return families.data.map((family) => ({
      ...family,
      aliases: [...new Set([...family.aliases, ...(byFamily.get(family.id) ?? [])])],
    }));
  });
}

/** Родовые сёла. Это не карта: координат городов здесь нет. */
export function loadDetails() {
  return readSlot(detailsSlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const details = await allRows(
      (from, to) =>
        db
          .from("family_details")
          .select("family_id,home_villages,home_village_sources,region,progenitor")
          .order("family_id")
          .range(from, to),
      MAX_ROWS,
    );
    if (details.error) throw new Error(details.error.message);
    return details.data;
  });
}

/**
 * Сводка для строки каталога (public_catalog_summary): сёла фамилии, включая переписи, и число фактов из книг.
 * Нет функции в базе или ошибка: null, каталог показывает строку по родовым сёлам, как раньше.
 */
export function loadCatalogSummary() {
  return readSlot(summarySlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const rpc = db.rpc.bind(db) as unknown as (fn: string) => { order: (c: string) => { range: (a: number, b: number) => PromiseLike<{ data: CatalogSummaryRow[] | null; error: { message: string } | null }> } };
    const rows = await allRows((from, to) => rpc("public_catalog_summary").order("family_id").range(from, to), MAX_ROWS);
    if (rows.error) {
      console.error("public_catalog_summary", rows.error.message);
      return null;
    }
    return rows.data;
  });
}

/** Опубликованные карточки. Истории и страница села читают тексты, поиск и каталог — нет. */
export function loadCards() {
  return readSlot(cardsSlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const cards = await allRows(
      (from, to) =>
        db
          .from("surname_cards")
          .select("id,family_id,title,summary,type,sort_order,source_title,source_url")
          .eq("status", "published")
          .order("sort_order")
          .order("id")
          .range(from, to),
      MAX_ROWS,
    );
    if (cards.error) throw new Error(cards.error.message);
    return cards.data;
  });
}

/** Только номера фамилий с опубликованной карточкой. Текст карточки не читается. */
export function loadCardFamilyIds() {
  if (cardsSlot.current && Date.now() - cardsSlot.current.at < FRESH_MS) {
    return Promise.resolve([...new Set(cardsSlot.current.value.map((card) => card.family_id))]);
  }
  return readSlot(cardIdsSlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const cards = await allRows(
      (from, to) => db.from("surname_cards").select("family_id").eq("status", "published").order("id").range(from, to),
      MAX_ROWS,
    );
    if (cards.error) throw new Error(cards.error.message);
    return [...new Set(cards.data.map((card) => card.family_id))];
  });
}

/** Города всего мира. Кэш общий с картой: поиск забирает отсюда только номера фамилий, не координаты. */
export function loadWorldCityRows() {
  return readSlot(worldCitiesSlot, () => loadCityRows());
}

export function loadParticipantStats() {
  return readSlot(participantsSlot, async () => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const [participants, counts] = await Promise.all([
      db.rpc("public_participant_count"),
      allRows((from, to) => db.rpc("public_family_participant_counts").order("family_id").range(from, to), MAX_ROWS),
    ]);
    if (participants.error) throw new Error("Не удалось загрузить статистику");
    if (counts.error) throw new Error("Не удалось загрузить участников");
    return { participantCount: Number(participants.data), participantCounts: counts.data };
  });
}

export async function loadCatalogSnapshot() {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.value;
  if (!loading) {
    loading = readSnapshot().finally(() => {
      loading = null;
    });
  }
  const value = await loading;
  cached = { at: Date.now(), value };
  return value;
}

async function readSnapshot(): Promise<CatalogSnapshot> {
  const [families, details, cards, cityRows, participants] = await Promise.all([
    loadFamilies(),
    loadDetails(),
    loadCards(),
    loadWorldCityRows(),
    loadParticipantStats(),
  ]);
  return {
    families,
    details,
    cards,
    cityRows,
    markCounts: markCountsFromRows(cityRows),
    participantCount: participants.participantCount,
    participantCounts: participants.participantCounts,
  };
}
