-- База фактов из книг (задание 9.12.2026, «База фактов из книг», п. 1).
-- Один факт = одна дословная цитата с книгой и страницей. Сайт до запуска на неё НЕ переключается:
-- таблица закрыта для всех, кроме админов (has_role), публичных функций нет.
-- Применяется только после «да» владельца; бэкап перед применением не нужен (новая таблица, старые не меняются).

create table public.book_facts (
  id uuid primary key default gen_random_uuid(),
  -- Фамилия: наша запись (если сопоставлена по family_key) и написание, как в книге.
  family_id uuid references public.families(id) on delete set null,
  family_name_in_book text not null check (length(btrim(family_name_in_book)) between 1 and 100),
  -- Тип: origin — происхождение, migration — переселение, village — село, event — событие,
  -- person — человек, kinship — родство, monument — памятник.
  kind text not null check (kind in ('origin', 'migration', 'village', 'event', 'person', 'kinship', 'monument')),
  summary text not null check (length(btrim(summary)) between 1 and 400),
  quote text not null check (length(btrim(quote)) between 1 and 2000),
  source_document_id uuid not null references public.source_documents(id),
  printed_page text check (printed_page is null or length(btrim(printed_page)) between 1 and 20),
  source_page_index integer check (source_page_index is null or source_page_index > 0),
  -- Статус: quote_found — цитата найдена на странице; second_pass — подтверждена вторым проходом;
  -- scan_checked — сверена со сканом; published — опубликована; rejected — отклонена (причина обязательна).
  status text not null default 'quote_found'
    check (status in ('quote_found', 'second_pass', 'scan_checked', 'published', 'rejected')),
  reject_reason text check (reject_reason is null or length(reject_reason) <= 1000),
  -- Откуда загружено: «batch-all/o-familii», «perepisi-1886», «tezki» и т. п., чтобы пачку можно было найти и откатить.
  loaded_from text not null check (length(btrim(loaded_from)) between 1 and 100),
  -- Связанная запись, если факт уже на сайте (карточка, связь родословной, известный человек).
  site_ref jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint book_facts_rejected_reason check (status <> 'rejected' or length(btrim(coalesce(reject_reason, ''))) > 0)
);

comment on table public.book_facts is
  'Факты из книг библиотеки: дословная цитата, книга, страница, статус проверки. Только для админов; сайт пока не читает.';

-- Один факт не загружается дважды: та же книга, страница, тип, фамилия и цитата.
create unique index book_facts_unique on public.book_facts
  (source_document_id, coalesce(source_page_index, 0), kind, family_name_in_book, md5(quote));
create index book_facts_family on public.book_facts (family_id) where family_id is not null;
create index book_facts_page on public.book_facts (source_document_id, source_page_index);
create index book_facts_status on public.book_facts (status);

create or replace function public.book_facts_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger book_facts_touch before update on public.book_facts
  for each row execute function public.book_facts_touch();

alter table public.book_facts enable row level security;
revoke all on public.book_facts from anon, authenticated;
grant select, insert, update, delete on public.book_facts to authenticated;

create policy book_facts_admin_select on public.book_facts for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create policy book_facts_admin_insert on public.book_facts for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin'));
create policy book_facts_admin_update on public.book_facts for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
create policy book_facts_admin_delete on public.book_facts for delete to authenticated
  using (public.has_role(auth.uid(), 'admin'));
