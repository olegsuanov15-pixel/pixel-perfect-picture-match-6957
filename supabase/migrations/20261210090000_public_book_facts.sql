-- Публичное чтение опубликованных фактов из книг (задание 10.12, пп. 2–3).
-- Таблица book_facts остаётся закрытой (только админ); гость получает лишь строки со статусом published
-- через узкую функцию: факт, дословная цитата, книга, печатная страница, село (если сверено). Таблицы не меняются.
create or replace function public.public_book_facts(_family_ids uuid[])
returns table(
  id uuid, family_id uuid, kind text, summary text, quote text, quote_only boolean,
  author text, title text, year integer, printed_page text, village text
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.family_id, f.kind, f.summary, f.quote,
         coalesce((f.site_ref ->> 'quote_only')::boolean, false),
         d.author_or_organization, d.title, d.publication_year, f.printed_page,
         f.site_ref ->> 'village'
  from public.book_facts f
  join public.source_documents d on d.id = f.source_document_id
  where f.status = 'published'
    and f.kind in ('migration', 'event', 'monument', 'village')
    and f.family_id = any (_family_ids[1:300])
  order by f.family_id, f.kind, d.publication_year, f.source_page_index nulls last, f.id
$$;

revoke all on function public.public_book_facts(uuid[]) from public;
grant execute on function public.public_book_facts(uuid[]) to anon, authenticated, service_role;

comment on function public.public_book_facts(uuid[]) is
  'Опубликованные факты из книг (status = published) для страниц фамилий и сёл; не больше 300 фамилий за вызов. Остальные строки book_facts закрыты.';
