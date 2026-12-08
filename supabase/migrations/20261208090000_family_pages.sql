-- Указатель в базе: «фамилия → книга, страница» по всем написаниям (название + family_aliases).
-- Полнотекстовый индекс (tsv, russian) и pg_trgm (source_pages_trgm_idx на content_norm) уже есть;
-- эта миграция таблиц не меняет, только добавляет функцию поверх них.
-- Точно: слово начинается с основы написания и имеет до 4 букв окончания (Суанов, СУАНОВ, Суановых).
-- Нечётко (для распознанных сканов): word_similarity ≥ _threshold, только если точного нет на странице;
-- такие строки — подсказка для проверки по скану, не факт.
create or replace function public.family_pages(
  _family_id uuid,
  _fuzzy boolean default false,
  _threshold real default 0.7
)
returns table(
  document_id uuid, title text, page_index integer, printed_page text,
  form text, how text, low_quality boolean, snippet text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if session_user <> 'postgres' and not public.has_role(auth.uid(), 'admin') then
    raise exception 'Нет прав администратора';
  end if;
  perform set_config('pg_trgm.word_similarity_threshold', greatest(least(_threshold, 1), 0.3)::text, true);
  return query
  with st as (
    select s.stem,
           '(^|[^[:alpha:]])(' || s.stem || '[[:alpha:]]{0,4})($|[^[:alpha:]])' as pat
    from public.family_search_stems() s
    where s.family_id = _family_id
  ),
  exact as (
    select p.document_id, p.page_index,
           max((regexp_match(p.content_norm, st.pat, 'i'))[2]) as form,
           'точно'::text as how
    from public.source_pages p
    join st on p.content_norm ilike '%' || st.stem || '%' and p.content_norm ~* st.pat
    group by p.document_id, p.page_index
  ),
  fuzzy as (
    select p.document_id, p.page_index,
           max((select w from regexp_split_to_table(p.content_norm, '[^[:alpha:]]+') w
                where length(w) >= length(st.stem) - 1
                order by similarity(lower(w), lower(st.stem)) desc limit 1)) as form,
           'нечётко'::text as how
    from public.source_pages p
    join st on p.content_norm %> st.stem
    where _fuzzy
      and not exists (select 1 from exact e where e.document_id = p.document_id and e.page_index = p.page_index)
    group by p.document_id, p.page_index
  ),
  hits as (select * from exact union all select * from fuzzy)
  select h.document_id, d.title, h.page_index, p.printed_page, h.form, h.how,
         coalesce((p.metadata ->> 'low_quality')::boolean, false),
         substr(p.content_norm, greatest(strpos(lower(p.content_norm), lower(h.form)) - 150, 1), 300 + length(h.form))
  from hits h
  join public.source_pages p on p.document_id = h.document_id and p.page_index = h.page_index
  join public.source_documents d on d.id = h.document_id
  order by h.how desc, d.title, h.page_index;
end
$$;

revoke all on function public.family_pages(uuid, boolean, real) from public, anon;
grant execute on function public.family_pages(uuid, boolean, real) to authenticated;

comment on function public.family_pages(uuid, boolean, real) is
  'Указатель «фамилия → книга, страница» по названию и всем написаниям из family_aliases; только для админа. how = точно | нечётко (нечёткое проверять по скану).';
