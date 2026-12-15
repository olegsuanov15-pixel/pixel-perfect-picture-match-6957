-- Блоки «Происхождение», «Родственные фамилии», «Известные люди» (решение владельца 15.12.2026).
-- public_book_facts отдаёт ещё виды origin, kinship, person и родство в обе стороны: факт родства фамилии A
-- с фамилией B (site_ref.related_family_id) виден и на странице B. Таблицы не меняются; гостю по-прежнему
-- только строки со статусом published. Тип результата меняется, поэтому функция пересоздаётся.
drop function if exists public.public_book_facts(uuid[]);

create function public.public_book_facts(_family_ids uuid[])
returns table(
  id uuid, family_id uuid, kind text, summary text, quote text, quote_only boolean,
  author text, title text, year integer, printed_page text, village text,
  related_family_id uuid, relation text, person text, years text,
  family_name text, family_slug text, related_name text, related_slug text, source_document_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.family_id, f.kind, f.summary, f.quote,
         coalesce((f.site_ref ->> 'quote_only')::boolean, false),
         d.author_or_organization, d.title, d.publication_year, f.printed_page,
         f.site_ref ->> 'village',
         r.id, f.site_ref ->> 'relation', f.site_ref ->> 'person', f.site_ref ->> 'years',
         own.name, own.slug, r.name, r.slug, f.source_document_id
  from public.book_facts f
  join public.source_documents d on d.id = f.source_document_id
  join public.families own on own.id = f.family_id
  left join public.families r on r.id = (f.site_ref ->> 'related_family_id')::uuid
  where f.status = 'published'
    and f.kind in ('migration', 'event', 'monument', 'village', 'origin', 'kinship', 'person')
    and (f.family_id = any (_family_ids[1:300])
         or (f.kind in ('origin', 'kinship') and r.id = any (_family_ids[1:300])))
  order by f.family_id, f.kind, d.publication_year, f.source_page_index nulls last, f.id
$$;

revoke all on function public.public_book_facts(uuid[]) from public;
grant execute on function public.public_book_facts(uuid[]) to anon, authenticated, service_role;

comment on function public.public_book_facts(uuid[]) is
  'Опубликованные факты из книг (status = published) для страниц фамилий и сёл, включая происхождение, родство (в обе стороны) и известных людей; не больше 300 фамилий за вызов. Остальные строки book_facts закрыты.';
