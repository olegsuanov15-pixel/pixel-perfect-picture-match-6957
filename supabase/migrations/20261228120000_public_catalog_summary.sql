-- Сводка для строки каталога (задача владельца 28.12.2026): сёла фамилии, включая сёла из переписей,
-- и число опубликованных фактов из книг. Только новая функция: таблицы, family_aliases, resolve_family
-- и map_points не меняются. Считается при каждом запросе, поэтому новые факты и сёла видны сами
-- (сервер сайта держит ответ не дольше минуты).
-- Без имён людей: из переписей берутся только село и число дворов.
-- Тёзки: уточнение (ущелье) отдаётся только у села, у которого есть одноимённое.
-- Откат: drop function if exists public.public_catalog_summary();
create or replace function public.public_catalog_summary()
returns table(family_id uuid, villages jsonb, fact_count integer, list_count integer, first_fact text)
language sql
stable
security definer
set search_path to ''
as $function$
  with fv as (
    select x.family_id, x.village_id, x.census
    from public.family_villages x
    where x.source <> 'сайт, источник не указан' or x.census_confirmed
  ),
  dup as (
    select v.name from public.villages v group by v.name having count(*) > 1
  ),
  vil as (
    select fv.family_id, v.name,
           case when v.name in (select dup.name from dup) then v.qualifier end as qualifier,
           max(coalesce((select max((c ->> 'дворы')::int) from jsonb_array_elements(fv.census) c), 0)) as dvory
    from fv join public.villages v on v.id = fv.village_id
    group by fv.family_id, v.id, v.name, v.qualifier
  ),
  facts as (
    select b.family_id,
           count(*) filter (where b.kind <> 'list')::int as n,
           count(*) filter (where b.kind = 'list')::int as l
    from public.book_facts b
    where b.status = 'published'
      and b.kind in ('migration', 'event', 'monument', 'village', 'origin', 'kinship', 'person', 'list')
    group by b.family_id
  ),
  ff as (
    select distinct on (b.family_id) b.family_id, b.summary
    from public.book_facts b
    join public.source_documents d on d.id = b.source_document_id
    where b.status = 'published'
      and b.kind in ('origin', 'migration')
      and not coalesce((b.site_ref ->> 'quote_only')::boolean, false)
      and coalesce(b.summary, '') <> ''
    order by b.family_id, case b.kind when 'origin' then 0 else 1 end, d.publication_year,
             b.source_page_index nulls last, b.id
  )
  select f.id,
         coalesce((select jsonb_agg(jsonb_build_object('name', vil.name, 'qualifier', vil.qualifier, 'dvory', vil.dvory)
                                    order by vil.dvory desc, vil.name)
                   from vil where vil.family_id = f.id), '[]'::jsonb),
         coalesce(facts.n, 0),
         coalesce(facts.l, 0),
         ff.summary
  from public.families f
  left join facts on facts.family_id = f.id
  left join ff on ff.family_id = f.id
  order by f.id
$function$;

revoke all on function public.public_catalog_summary() from public;
grant execute on function public.public_catalog_summary() to anon, authenticated;
