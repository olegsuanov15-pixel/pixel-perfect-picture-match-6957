import { publicFamilyReader } from "./family-cache";
import { villageBlocks } from "./village-blocks";
import { factsOf, type BookFact } from './book-facts';
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { spellings, type Spelling } from "./spellings";
import { familyKey } from "./family-normalization";
import { matchesSurname, sourcedHistories } from "./catalog-rules";
import { buildLineage, relatedFamilies } from "./lineage";
import { loadLineageBundle, type LineageDb } from "./lineage-bundle";
import { directoryRows } from "./catalog-directory";
import { catalogLine } from "./catalog-line";
import { loadSurnameContext, loadClaimIndex, loadCardFamilyIds, loadCards, loadCatalogSnapshot, loadCatalogSummary, loadCityRows, loadDetails, loadFamilies, loadWorldCityRows, type CatalogSnapshot } from "./catalog-snapshot";
import { citiesFromFamilyRows, markCountsFromRows } from "./map-cities";
import { visibleVillages, withoutHeadings, type CensusVillage } from "./family-villages";
// Пустые фамилии без точек на карте (задача владельца 8.12.2026, п. 4а): скрыты из каталога и поиска, из базы не удалены.
// Список: docs/pustye-familii.md, пересчёт scripts/razbor/o_familii.py.
import HIDDEN_FAMILIES from "@/data/familii-skryty.json";
const hiddenFamily = (id: string) => id in (HIDDEN_FAMILIES as Record<string, string>);
import OLD_FAMILY_SLUGS from "@/data/old-family-slugs.json";

export const CATALOG_SCOPES = ["map", "pins", "list", "search", "places", "names", "stories", "village"] as const;
export type CatalogScope = (typeof CATALOG_SCOPES)[number];

/**
 * Один снимок больше не уезжает на все страницы.
 * Карта — главная. Каталог — фамилии, сёла и числа. Поиск — только совпавшие фамилии.
 * Страница рода берёт сёла для ссылок, без городов и без текстов карточек.
 */
export function shapeCatalog(scope: CatalogScope, q: string, snapshot: CatalogSnapshot, cardIds: readonly string[] = []) {
  const named = snapshot.families.filter((family) => !hiddenFamily(family.id) && (!q || matchesSurname(family, q)));
  const visibleIds = new Set<string>([
    ...snapshot.cityRows.map((row) => row.family_id),
    ...snapshot.details.map((row) => row.family_id),
    ...(snapshot.cards.length > 0 ? snapshot.cards.map((card) => card.family_id) : cardIds),
  ]);
  const details = snapshot.details.map((row) => visibleVillages(row.family_id, row));
  const families = named.filter((family) => visibleIds.has(family.id));
  const bare = {
    participantCounts: [] as CatalogSnapshot["participantCounts"],
    participantCount: 0,
    families,
    allFamilies: named,
    details,
    cards: snapshot.cards,
    markCounts: snapshot.markCounts,
    cities: [] as ReturnType<typeof citiesFromFamilyRows>,
  };
  if (scope === "search") return { ...bare, allFamilies: families, details: [], cards: [], markCounts: [] };
  if (scope === "names") return { ...bare, details: [], cards: [], markCounts: [], cities: [] };
  if (scope === "list") {
    return {
      ...bare,
      cards: [],
      // В строке каталога только название села. Источники, регион и родоначальник остаются на странице фамилии.
      details: details.map((row) => ({
        family_id: row.family_id,
        home_villages: row.home_villages,
        home_village_sources: null,
        region: "",
        progenitor: "",
      })),
    };
  }
  if (scope === "places") return { ...bare, cards: [], markCounts: [] };
  if (scope === "stories") return { ...bare, details: [], markCounts: [] };
  if (scope === "village") return { ...bare, markCounts: [] };
  const familyById = new Map(snapshot.families.map((family) => [family.id, family]));
  const cities = citiesFromFamilyRows(snapshot.cityRows, (id) => {
    const family = familyById.get(id);
    return family && !hiddenFamily(family.id) ? family : undefined;
  });
  if (scope === "pins") return { ...bare, families: [], allFamilies: [], cities };
  return { ...bare, participantCounts: snapshot.participantCounts, participantCount: snapshot.participantCount, cities: q ? [] : cities };
}

export const getCatalog = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z.object({ q: z.string().max(150).default(""), scope: z.enum(CATALOG_SCOPES).default("map") }).parse(input),
  )
  .handler(({ data }) => readCatalog(data));

async function readCatalog(data: { scope: CatalogScope; q: string }) {
    if (data.scope === "map") return { ...shapeCatalog("map", data.q, await loadCatalogSnapshot()), lines: null };
    const needDetails = data.scope === "list" || data.scope === "places" || data.scope === "village" || data.scope === "search";
    const needCards = data.scope === "stories" || data.scope === "village";
    // Числа отметок для сортировки каталога и «есть ли фамилия на карте» для поиска.
    // В ответ уходят числа или фамилии, не координаты городов.
    const needCities = data.scope === "pins" || data.scope === "list" || data.scope === "search";
    const [families, details, cards, cardIds, cityRows, summary] = await Promise.all([
      loadFamilies(),
      needDetails ? loadDetails() : Promise.resolve([]),
      needCards ? loadCards() : Promise.resolve([]),
      data.scope === "search" ? loadCardFamilyIds() : Promise.resolve([]),
      needCities ? loadWorldCityRows() : Promise.resolve([]),
      data.scope === "list" ? loadCatalogSummary() : Promise.resolve(null),
    ]);
    const shaped = shapeCatalog(
      data.scope,
      data.q,
      {
        families,
        details,
        cards,
        cityRows,
        markCounts: data.scope === "pins" ? [] : markCountsFromRows(cityRows),
        participantCount: 0,
        participantCounts: [],
      },
      cardIds,
    );
    // Строка каталога: сёла с переписями и факты из книг. null — сводки нет, строка по родовым сёлам.
    if (data.scope !== "list") return { ...shaped, lines: null };
    const byFamily = summary ? new Map(summary.map((row) => [row.family_id, row])) : null;
    const homes = new Map(shaped.details.map((row) => [row.family_id, row.home_villages ?? []]));
    return {
      ...shaped,
      lines: Object.fromEntries(
        shaped.allFamilies.map((f) => [f.id, catalogLine(homes.get(f.id) ?? [], byFamily ? byFamily.get(f.id) : null)]),
      ) as Record<string, string>,
    };
  }

export const getDirectory = createServerFn({ method: "GET" }).handler(async () => {
  const { loadDirectory } = await import("./catalog-snapshot");
  return loadDirectory(async () => {
    const list = await readCatalog({ scope: "list", q: "" });
    return directoryRows(list.allFamilies, list.lines!, new Map(list.markCounts.map(row => [row.family_id, row.count])));
  });
});

export const getFamily = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z
          .string()
          .regex(/^[\p{L}0-9-]+$/u)
          .max(150),
      })
      .parse(input),
  )
  .handler(async ({ data }) => readPublicFamily(data.slug));

const readPublicFamily = /* @__PURE__ */ publicFamilyReader(async (slug, skipCache) => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    let familyResponse = await db
      .from("families")
      .select("id,name,slug,aliases,is_stub")
      .eq("slug", slug)
      .maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) familyResponse = await db.from('families').select('id,name,slug,aliases,is_stub').ilike('name',slug).maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) {
      // Написание или старое название склеенной фамилии: по ключу, как public.family_key (регистр и -ов/-овы не важны).
      // Одно написание бывает у нескольких фамилий: тогда не выбираем сами, а показываем выбор.
      let alias=await db.from('family_aliases').select('family_id').eq('alias',slug);
      if(!alias.error&&!alias.data?.length) alias=await db.from('family_aliases').select('family_id').eq('alias_key',familyKey(slug));
      if(alias.error) throw new Error(alias.error.message);
      const ids=[...new Set((alias.data??[]).map((row:{family_id:string})=>row.family_id))];
      if(ids.length>1){
        skipCache();
        const choices=await db.from('families').select('name,slug').in('id',ids).order('name');
        if(choices.error) throw new Error(choices.error.message);
        return {choices:choices.data as {name:string;slug:string}[]};
      }
      if(ids.length===1) familyResponse=await db.from('families').select('id,name,slug,aliases,is_stub').eq('id',ids[0]!).maybeSingle();
    }
    // Старый адрес family-<uuid> (до 8.12.2026; uuid в адресе не равен id фамилии): новый адрес по таблице,
    // маршрут отдаёт 301 на него.
    const newSlug = !familyResponse.data ? (OLD_FAMILY_SLUGS as Record<string, string>)[slug] : undefined;
    if (newSlug) familyResponse = await db.from('families').select('id,name,slug,aliases,is_stub').eq('slug', newSlug).maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) return null;
    const family = familyResponse.data;
    const getContext = () => loadSurnameContext(async () => {
      const [{ buildSurnameContext }, families, details] = await Promise.all([
        import("./surname-context"), loadFamilies(), loadDetails(),
      ]);
      return buildSurnameContext(
        families.filter(f => !hiddenFamily(f.id) && matchesSurname(f, "")),
        details.map(d => visibleVillages(d.family_id, d)),
      );
    });
    // Embedded resources stay under the same anonymous RLS policies and keep
    // left joins: a family without a history, a card or a spelling still exists.
    async function readContent(id: string) {
      const result = await db.from("families").select(`
        id,
        family_histories(id,title,body,published,family_history_sources(id,pages,history_sources(id,title,author_or_organization,url,publication_year,published))),
        surname_cards(id,family_id,type,title,summary,source_title,source_url,sort_order,status,origin),
        family_details!family_details_family_id_fkey(home_villages,home_village_sources,region,related_family_ids,related_family_names,progenitor),
        family_aliases(alias,source)
      `).eq("id", id)
        .eq("family_histories.published", true)
        .eq("surname_cards.status", "published")
        .not("family_aliases.source", "is", null)
        .order("created_at", { referencedTable: "family_histories" })
        .order("sort_order", { referencedTable: "surname_cards" })
        .order("created_at", { referencedTable: "surname_cards" })
        .maybeSingle();
      if (result.data) {
        const row = result.data;
        return {
          historyResponse: { data: row.family_histories, error: null },
          cards: { data: row.surname_cards, error: null },
          details: { data: row.family_details, error: null },
          spellingRows: { data: row.family_aliases, error: null },
        };
      }
      // Only a missing/ambiguous schema relationship warrants a legacy retry.
      if (result.error?.code !== "PGRST200" && result.error?.code !== "PGRST201") {
        throw new Error(result.error?.message ?? "Фамилия не найдена");
      }
      const [historyResponse, cards, details, spellingRows] = await Promise.all([
      db
        .from("family_histories")
        .select(
          "id,title,body,published,family_history_sources(id,pages,history_sources(id,title,author_or_organization,url,publication_year,published))",
        )
        .eq("family_id", id)
        .eq("published", true)
        .order("created_at"),
      db.from('surname_cards').select('id,family_id,type,title,summary,source_title,source_url,sort_order,status,origin').eq('family_id',id).eq('status','published').order('sort_order').order('created_at'),
      db.from('family_details').select('home_villages,home_village_sources,region,related_family_ids,related_family_names,progenitor').eq('family_id',id).maybeSingle(),
      (db as unknown as { from: (t: string) => any }).from('family_aliases').select('alias,source').eq('family_id',id).not('source','is',null) as PromiseLike<{ data: Spelling[] | null; error: unknown }>,
      ]);
      return { historyResponse, cards, details, spellingRows };
    }
    const getLineage = async () => {
      const index = await loadClaimIndex().catch(error => {
        if (error instanceof Error && error.message === "Слишком много строк") return undefined;
        throw error;
      });
      return loadLineageBundle(db as unknown as LineageDb, family.id, index);
    };
    const [{historyResponse, cards, details, spellingRows}, lineageBundle, contextFor, tableVillages, bookFacts, cityRows]=await Promise.all([
      readContent(family.id),
      getLineage(),
      getContext(),
      // Сёла из таблиц: узкая функция, таблицы сёл закрыты (миграция 20261208200000). Типы базы не перегенерированы.
      (db.rpc as unknown as (fn:string,args:object)=>PromiseLike<{data:CensusVillage[]|null;error:unknown}>)('public_family_villages',{_family_id:family.id}),
      // «Известные люди» берутся только из book_facts (kind person), старая таблица известных людей сайтом не читается
      // (решение владельца 17.12.2026: один источник, снятый факт сразу пропадает со страницы).
      // Факты из книг (book_facts, только published): узкая функция, таблица закрыта (миграция 20261210090000).
      (db.rpc as unknown as (fn:string,args:object)=>PromiseLike<{data:BookFact[]|null;error:unknown}>)('public_book_facts',{_family_ids:[family.id]}),
      loadCityRows(family.id),
    ]);
    if (historyResponse.error) throw new Error(historyResponse.error.message);
    if(cards.error||details.error)throw new Error('Не удалось загрузить источники');
    const {claims,families:related,ancestors}=lineageBundle;
    const claimCardIds=[...new Set(claims.flatMap(c=>c.source_card_id?[c.source_card_id]:[]))];
    const hasBooks=claims.some(c=>c.source_document_id);
    const [claimCards,books]=await Promise.all([
      claimCardIds.length?db.from('surname_cards').select('id,type,source_title,source_url').in('id',claimCardIds).eq('status','published'):Promise.resolve({data:[],error:null}),
      hasBooks?db.rpc('public_lineage_sources'):Promise.resolve({data:[],error:null}),
    ]);
    if(claimCards.error||books.error)throw new Error('Не удалось загрузить источники');
    const bookSources=(books.data??[]).map(b=>({id:b.id,type:'book',source_title:b.citation,source_url:b.url}));
    const lineage=buildLineage(family.id,claims,ancestors,related,[...(claimCards.data??[]),...bookSources]);
    const relatedLinks=relatedFamilies(family.id,claims,related,[...(claimCards.data??[]),...bookSources]);
    if (tableVillages.error || bookFacts.error || spellingRows.error) skipCache();
    const named = { id: family.id, name: family.name, slug: family.slug };
    const visible = visibleVillages(family.id, details.data);
    const blocks = villageBlocks({
      homeVillages: visible?.home_villages ?? [],
      region: visible?.region,
      progenitor: visible?.progenitor,
      sources: visible?.home_village_sources,
      table: tableVillages.error ? [] : tableVillages.data ?? [],
      migrationSummaries: factsOf(bookFacts.error ? [] : bookFacts.data ?? [], "migration", family.id).map(f => f.summary),
    });
    const names = [...blocks.origins, ...blocks.moved, ...blocks.named, ...blocks.census].map(item => item.name);

    return {family, navigation: contextFor(family.id, related, names),spellings:spellingRows.error?[]:spellings(family.name,spellingRows.data??[]),cards:cards.data,details:visible,censusVillages:tableVillages.error?[]:withoutHeadings(tableVillages.data??[]),related,bookFacts:bookFacts.error?[]:(bookFacts.data??[]),lineage,relatedLinks,histories:sourcedHistories(historyResponse.data),cities:citiesFromFamilyRows(cityRows,()=>named)};
});

// Факты из книг для страницы села: только опубликованные, по фамилиям села (узкая функция public_book_facts).
export const getVillageFacts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ familyIds: z.array(z.string().uuid()).max(300) }).parse(input))
  .handler(async ({ data }) => {
    if (!data.familyIds.length) return [] as BookFact[];
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    const response = await (db.rpc as unknown as (fn: string, args: object) => PromiseLike<{ data: BookFact[] | null; error: unknown }>)("public_book_facts", { _family_ids: data.familyIds });
    return response.error ? [] : (response.data ?? []);
  });
