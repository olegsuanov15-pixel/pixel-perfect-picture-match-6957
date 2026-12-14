import type { BookFact } from './book-facts';
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { spellings, type Spelling } from "./spellings";
import { familyKey } from "./family-normalization";
import { matchesSurname, publicMarks, sourcedHistories } from "./catalog-rules";
import { buildLineage, relatedFamilies } from "./lineage";
import { allRows } from "./all-rows";
import { visibleVillages, withoutHeadings, type CensusVillage } from "./family-villages";
// Пустые фамилии без точек на карте (задача владельца 8.12.2026, п. 4а): скрыты из каталога и поиска, из базы не удалены.
// Список: docs/pustye-familii.md, пересчёт scripts/razbor/o_familii.py.
import HIDDEN_FAMILIES from "@/data/familii-skryty.json";
const hiddenFamily = (id: string) => id in (HIDDEN_FAMILIES as Record<string, string>);
import type { NotablePerson } from "./notable";
import OLD_FAMILY_SLUGS from "@/data/old-family-slugs.json";

export const getCatalog = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ q: z.string().max(150).default("") }).parse(input))
  .handler(async ({ data }) => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    // Всё, кроме постраничной выборки фамилий, запрашивается параллельно с ней.
    const rest = Promise.all([
      allRows((a,b)=>db.from('family_aliases').select('alias,family_id').order('alias').range(a,b)),
      db.rpc("public_map_points"),
      allRows((a,b)=>db.from('family_details').select('family_id,home_villages,home_village_sources,region,progenitor').order('family_id').range(a,b)),
      allRows((a,b)=>db.from('surname_cards').select('id,family_id,title,summary,type,sort_order,source_title,source_url').eq('status','published').order('sort_order').order('id').range(a,b)),
      db.rpc('public_participant_count'),
      db.rpc('public_family_participant_counts'),
    ]);
    const families = [];
    for (let offset = 0; ; offset += 1000) {
      const response = await db
        .from("families")
        .select("id,name,slug,aliases")
        .order("name")
        .range(offset, offset + 999);
      if (response.error) throw new Error(response.error.message);
      families.push(...response.data);
      if (response.data.length < 1000) break;
    }
    const [aliases,response,details,cards,participants,counts]=await rest;
    if(aliases.error)throw new Error('Не удалось загрузить варианты фамилий');
    const byFamily=new Map<string,string[]>();
    for(const a of aliases.data){const list=byFamily.get(a.family_id);if(list)list.push(a.alias);else byFamily.set(a.family_id,[a.alias]);}
    for(const family of families) family.aliases=[...new Set([...family.aliases,...(byFamily.get(family.id)??[])])];
    if(response.error)throw new Error(response.error.message);
    const marks=publicMarks(response.data);
    if(details.error)throw new Error(details.error.message);
    if(cards.error)throw new Error(cards.error.message);
    const visibleIds=new Set([...marks.map(m=>m.family_id),...details.data.map(d=>d.family_id),...cards.data.map(c=>c.family_id)]);
    if(participants.error)throw new Error('Не удалось загрузить статистику');
    if(counts.error)throw new Error('Не удалось загрузить участников');
    return {participantCounts:counts.data,participantCount:Number(participants.data),families:families.filter(f=>visibleIds.has(f.id)&&!hiddenFamily(f.id)&&matchesSurname(f,data.q)),allFamilies:families.filter(f=>!hiddenFamily(f.id)&&matchesSurname(f,data.q)),details:details.data.map(d=>visibleVillages(d.family_id,d)),cards:cards.data,marks};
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
  .handler(async ({ data }) => {
    const { publicDatabase } = await import("./catalog.server");
    const db = publicDatabase();
    let familyResponse = await db
      .from("families")
      .select("id,name,slug,aliases,is_stub")
      .eq("slug", data.slug)
      .maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) familyResponse = await db.from('families').select('id,name,slug,aliases,is_stub').ilike('name',data.slug).maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) {
      // Написание или старое название склеенной фамилии: по ключу, как public.family_key (регистр и -ов/-овы не важны).
      let alias=await db.from('family_aliases').select('family_id').eq('alias',data.slug).limit(1).maybeSingle();
      if(!alias.data) alias=await db.from('family_aliases').select('family_id').eq('alias_key',familyKey(data.slug)).limit(1).maybeSingle();
      if(alias.data) familyResponse=await db.from('families').select('id,name,slug,aliases,is_stub').eq('id',alias.data.family_id).maybeSingle();
    }
    // Старый адрес family-<uuid> (до 8.12.2026; uuid в адресе не равен id фамилии): новый адрес по таблице,
    // маршрут отдаёт 301 на него.
    const newSlug = !familyResponse.data ? (OLD_FAMILY_SLUGS as Record<string, string>)[data.slug] : undefined;
    if (newSlug) familyResponse = await db.from('families').select('id,name,slug,aliases,is_stub').eq('slug', newSlug).maybeSingle();
    if (familyResponse.error) throw new Error(familyResponse.error.message);
    if (!familyResponse.data) return null;
    const family = familyResponse.data;
    // Все запросы фамилии сразу, а не по очереди: каждый ждёт ответа базы (страница фамилии грузилась ~2 с).
    const [historyResponse,response,cards,details,related,claims,ancestors,tableVillages,notable,bookFacts,spellingRows]=await Promise.all([
      db
        .from("family_histories")
        .select(
          "id,title,body,published,family_history_sources(id,pages,history_sources(id,title,author_or_organization,url,publication_year,published))",
        )
        .eq("family_id", family.id)
        .eq("published", true)
        .order("created_at"),
      db.rpc("public_map_points"),
      db.from('surname_cards').select('id,family_id,type,title,summary,source_title,source_url,sort_order,status,origin').eq('family_id',family.id).eq('status','published').order('sort_order').order('created_at'),
      db.from('family_details').select('home_villages,home_village_sources,region,related_family_ids,related_family_names,progenitor').eq('family_id',family.id).maybeSingle(),
      allRows((a,b)=>db.from('families').select('id,name,slug,aliases,is_stub').order('name').order('id').range(a,b)),
      allRows((a,b)=>db.from('lineage_claims').select('id,relation,subject_family_id,subject_ancestor_id,object_family_id,object_ancestor_id,source_card_id,source_document_id,quote,page,reason').eq('status','approved').order('id').range(a,b)),
      allRows((a,b)=>db.from('ancestors').select('id,name,village').order('id').range(a,b)),
      // Сёла из таблиц: узкая функция, таблицы сёл закрыты (миграция 20261208200000). Типы базы не перегенерированы.
      (db.rpc as unknown as (fn:string,args:object)=>PromiseLike<{data:CensusVillage[]|null;error:unknown}>)('public_family_villages',{_family_id:family.id}),
      // Известные представители: только опубликованные (RLS тоже отдаёт только published).
      // Таблица новее сгенерированных типов (types.ts не правим вручную): строки описаны в notable.ts.
      (db as unknown as { from: (t: string) => any }).from('notable_people').select('id,person,years,about,page,source_document_id').eq('family_id',family.id).eq('status','published').order('person') as PromiseLike<{ data: NotablePerson[] | null; error: { message: string } | null }>,
      // Факты из книг (book_facts, только published): узкая функция, таблица закрыта (миграция 20261210090000).
      (db.rpc as unknown as (fn:string,args:object)=>PromiseLike<{data:BookFact[]|null;error:unknown}>)('public_book_facts',{_family_ids:[family.id]}),
      // Написания с источником (family_aliases.source): осетинская, грузинская и другие формы.
      (db as unknown as { from: (t: string) => any }).from('family_aliases').select('alias,source').eq('family_id',family.id).not('source','is',null) as PromiseLike<{ data: Spelling[] | null; error: unknown }>,
    ]);
    if (historyResponse.error) throw new Error(historyResponse.error.message);
    if(response.error)throw new Error(response.error.message);
    if(cards.error||details.error||related.error||claims.error||ancestors.error||notable.error)throw new Error('Не удалось загрузить источники');
    const claimCardIds=[...new Set(claims.data.flatMap(c=>c.source_card_id?[c.source_card_id]:[]))];
    const hasBooks=claims.data.some(c=>c.source_document_id);
    const [claimCards,books]=await Promise.all([
      claimCardIds.length?db.from('surname_cards').select('id,type,source_title,source_url').in('id',claimCardIds).eq('status','published'):Promise.resolve({data:[],error:null}),
      hasBooks?db.rpc('public_lineage_sources'):Promise.resolve({data:[],error:null}),
    ]);
    if(claimCards.error||books.error)throw new Error('Не удалось загрузить источники');
    const bookSources=(books.data??[]).map(b=>({id:b.id,type:'book',source_title:b.citation,source_url:b.url}));
    const lineage=buildLineage(family.id,claims.data,ancestors.data,related.data,[...(claimCards.data??[]),...bookSources]);
    const relatedLinks=relatedFamilies(family.id,claims.data,related.data,[...(claimCards.data??[]),...bookSources]);
    return {family,spellings:spellingRows.error?[]:spellings(family.name,spellingRows.data??[]),cards:cards.data,details:visibleVillages(family.id,details.data),censusVillages:tableVillages.error?[]:withoutHeadings(tableVillages.data??[]),related:related.data,notable:notable.data,bookFacts:bookFacts.error?[]:(bookFacts.data??[]),lineage,relatedLinks,histories:sourcedHistories(historyResponse.data),marks:publicMarks(response.data).filter(m=>m.family_id===family.id)};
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
