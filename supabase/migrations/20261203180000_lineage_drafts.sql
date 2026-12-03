-- Механика родословной, этапы 2–3: черновики связей из библиотеки источников, автопроверка, очередь.
-- Сканер (scripts/lineage-scan.ts) пишет только черновики (status draft); публикует всегда админ.

-- 1. Разрешённые сайты (PRODUCT.md). Новый сайт добавляет только владелец.
create table public.allowed_source_sites (
  domain text primary key check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  name text not null check (length(btrim(name)) between 1 and 150),
  created_at timestamptz not null default now()
);
insert into public.allowed_source_sites (domain, name) values
  ('lostosetia.ru', 'Потерянная Осетия'),
  ('soigsi.com', 'СОИГСИ'),
  ('search.rsl.ru', 'РГБ'),
  ('cgarso.ru', 'ЦГА РСО-А'),
  ('archive.gov.ge', 'Национальный архив Грузии');
alter table public.allowed_source_sites enable row level security;
create policy "allowed sites read" on public.allowed_source_sites for select to anon, authenticated using (true);
create policy "allowed sites admin" on public.allowed_source_sites for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));
grant select on public.allowed_source_sites to anon;
grant select, insert, update, delete on public.allowed_source_sites to authenticated;
grant all on public.allowed_source_sites to service_role;

-- 2. Когда сканер прошёл книгу: повторный запуск берёт новые книги целиком,
--    а пройденные только для фамилий, добавленных после прохода.
alter table public.source_documents add column lineage_scanned_at timestamptz;

-- 3. Связь может опираться на страницу книги из библиотеки, а не только на карточку.
--    В черновике фамилии может ещё не быть в базе (как Дауровы): тогда хранится написание из источника.
alter table public.lineage_claims
  alter column source_card_id drop not null,
  add column source_document_id uuid references public.source_documents(id) on delete restrict,
  add column source_page_index integer check (source_page_index is null or source_page_index > 0),
  add column subject_name text check (subject_name is null or length(btrim(subject_name)) between 1 and 100),
  add column object_name text check (object_name is null or length(btrim(object_name)) between 1 and 100),
  add column checks jsonb not null default '{}'::jsonb,
  drop constraint lineage_claims_one_subject,
  drop constraint lineage_claims_one_object,
  drop constraint lineage_claims_not_self,
  drop constraint lineage_claims_shape;

alter table public.lineage_claims
  add constraint lineage_claims_source check (
    num_nonnulls(source_card_id, source_document_id) = 1
    and (source_document_id is null or source_page_index is not null)),
  -- Сторона связи: ровно одна запись в базе, либо (только в черновике или отклонённой) написание из источника.
  add constraint lineage_claims_one_subject check (
    num_nonnulls(subject_family_id, subject_ancestor_id) = 1
    or (num_nonnulls(subject_family_id, subject_ancestor_id) = 0 and subject_name is not null and status in ('draft', 'rejected'))),
  add constraint lineage_claims_one_object check (
    num_nonnulls(object_family_id, object_ancestor_id) = 1
    or (num_nonnulls(object_family_id, object_ancestor_id) = 0 and object_name is not null and status in ('draft', 'rejected'))),
  add constraint lineage_claims_not_self check (
    coalesce(subject_family_id, subject_ancestor_id) is distinct from coalesce(object_family_id, object_ancestor_id)
    or coalesce(subject_family_id, subject_ancestor_id) is null),
  -- Какие пары допустимы. Сторона без id в черновике считается фамилией.
  add constraint lineage_claims_shape check (
       (relation = 'descends_from' and subject_ancestor_id is null and object_ancestor_id is not null)
    or (relation = 'branched_from' and subject_ancestor_id is null and object_ancestor_id is null)
    or (relation = 'sibling_of' and ((subject_ancestor_id is not null and object_ancestor_id is not null)
                                  or (subject_ancestor_id is null and object_ancestor_id is null)))
    or (relation = 'related_unspecified' and subject_ancestor_id is null and object_ancestor_id is null));

-- Ключ черновика: одна и та же связь из одного места источника записывается один раз,
-- и отклонённую сканер больше не предлагает. «Родственные» не зависят от порядка сторон.
alter table public.lineage_claims add column draft_key text generated always as (
  case when relation = 'related_unspecified' then
    least(coalesce(subject_family_id::text, 'n:' || lower(btrim(subject_name))), coalesce(object_family_id::text, 'n:' || lower(btrim(object_name))))
    || '|' || relation || '|' ||
    greatest(coalesce(subject_family_id::text, 'n:' || lower(btrim(subject_name))), coalesce(object_family_id::text, 'n:' || lower(btrim(object_name))))
  else
    coalesce(subject_family_id::text, subject_ancestor_id::text, 'n:' || lower(btrim(subject_name)))
    || '|' || relation || '|' ||
    coalesce(object_family_id::text, object_ancestor_id::text, 'n:' || lower(btrim(object_name)))
  end
  || '|' || coalesce(source_card_id::text, source_document_id::text) || '|' || coalesce(source_page_index::text, '')
) stored;
create unique index lineage_claims_draft_key on public.lineage_claims (draft_key);
create index lineage_claims_source_document on public.lineage_claims (source_document_id);

-- 4. Автопроверка. Считается в базе при каждой записи, поэтому ей нельзя подсунуть готовый результат.
--    Что не прошло, показывается в очереди, а не скрывается. Одобрить связь, не прошедшую
--    обязательные проверки, база не даст.
create or replace function public.lineage_claim_checks(c public.lineage_claims)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'quote_on_page', case
      when c.source_document_id is not null then exists (
        select 1 from source_pages p
        where p.document_id = c.source_document_id and p.page_index = c.source_page_index
          and position(c.quote in p.content_norm) > 0)
      else exists (
        select 1 from surname_cards s where s.id = c.source_card_id
          and position(regexp_replace(c.quote, '\s+', ' ', 'g') in regexp_replace(s.summary, '\s+', ' ', 'g')) > 0)
        or exists (select 1 from source_pages p where position(c.quote in p.content_norm) > 0)
      end,
    'source_allowed', case
      when c.source_document_id is not null then exists (
        select 1 from source_documents d where d.id = c.source_document_id and d.status = 'ready')
      else exists (
        select 1 from surname_cards s join allowed_source_sites a
          on lower(substring(s.source_url from '^https?://([^/:?#]+)')) in (a.domain, 'www.' || a.domain)
        where s.id = c.source_card_id)
      end,
    'subject_exists', num_nonnulls(c.subject_family_id, c.subject_ancestor_id) = 1,
    'object_exists', num_nonnulls(c.object_family_id, c.object_ancestor_id) = 1,
    'page_known', c.page is not null,
    'not_rejected_before', not exists (
      select 1 from lineage_claims r
      where r.id <> c.id and r.status = 'rejected' and r.relation = c.relation
        and coalesce(r.subject_family_id, r.subject_ancestor_id) is not distinct from coalesce(c.subject_family_id, c.subject_ancestor_id)
        and coalesce(r.object_family_id, r.object_ancestor_id) is not distinct from coalesce(c.object_family_id, c.object_ancestor_id)
        and coalesce(c.subject_family_id, c.subject_ancestor_id) is not null)
  );
$$;
revoke all on function public.lineage_claim_checks(public.lineage_claims) from public, anon, authenticated;

create or replace function public.lineage_claims_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.checks := public.lineage_claim_checks(new);
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    if not ((new.checks ->> 'subject_exists')::boolean and (new.checks ->> 'object_exists')::boolean) then
      raise exception 'Сначала свяжите связь с фамилиями в базе (или создайте заготовку)';
    end if;
    if not (new.checks ->> 'source_allowed')::boolean then
      raise exception 'Источник не из разрешённого списка';
    end if;
    if new.source_document_id is not null and not ((new.checks ->> 'quote_on_page')::boolean and (new.checks ->> 'page_known')::boolean) then
      raise exception 'Цитаты нет на странице книги или не указана напечатанная страница';
    end if;
  end if;
  return new;
end;
$$;
create trigger lineage_claims_before_write
  before insert or update on public.lineage_claims
  for each row execute function public.lineage_claims_before_write();

-- Пересчитать проверки у уже внесённых связей (статусы не меняются).
update public.lineage_claims set checks = public.lineage_claim_checks(lineage_claims);

-- 5. Публичное чтение: одобренные связи с опубликованной карточкой или с книгой из библиотеки.
drop policy "lineage claims public read" on public.lineage_claims;
create policy "lineage claims public read" on public.lineage_claims
  for select to anon, authenticated
  using (status = 'approved' and (
    exists (select 1 from public.surname_cards c where c.id = source_card_id and c.status = 'published')
    or exists (select 1 from public.source_documents d where d.id = source_document_id and d.status = 'ready')));

drop policy "ancestors public read" on public.ancestors;
create policy "ancestors public read" on public.ancestors
  for select to anon, authenticated
  using (exists (
    select 1 from public.lineage_claims l
    where l.status = 'approved'
      and (l.subject_ancestor_id = ancestors.id or l.object_ancestor_id = ancestors.id)
      and (exists (select 1 from public.surname_cards c where c.id = l.source_card_id and c.status = 'published')
        or exists (select 1 from public.source_documents d where d.id = l.source_document_id and d.status = 'ready'))));

-- Сама библиотека остаётся закрытой; наружу отдаётся только строка для цитаты тех книг,
-- на которые уже опирается одобренная связь.
create or replace function public.public_lineage_sources()
returns table (id uuid, citation text, url text)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.citation, d.url from source_documents d
  where d.status = 'ready'
    and exists (select 1 from lineage_claims l where l.source_document_id = d.id and l.status = 'approved');
$$;
revoke all on function public.public_lineage_sources() from public;
grant execute on function public.public_lineage_sources() to anon, authenticated, service_role;
