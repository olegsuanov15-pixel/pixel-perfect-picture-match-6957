-- Варианты написания имени предка (решение владельца 8.12.2026, правила п. 3):
-- если у предков разное написание, но совпадает контекст (тот же отец или сыновья, то же село, та же фамилия),
-- это один человек: одна запись в ancestors, другие написания здесь, каждое с источником и страницей
-- (Цимити / Цмити, Калог / Калока / Калаог, Дадыг / Дадаг). По одному имени без контекста не склеивать.
create table public.ancestor_aliases (
  id uuid primary key default gen_random_uuid(),
  ancestor_id uuid not null references public.ancestors(id) on delete cascade,
  alias text not null check (length(btrim(alias)) between 1 and 100),
  source text not null check (length(btrim(source)) between 1 and 300),
  page text check (page is null or length(btrim(page)) between 1 and 20),
  context text check (context is null or length(context) <= 500),   -- чем совпал контекст: «тот же отец Цимити, сыновья …»
  created_at timestamptz not null default now()
);
create unique index ancestor_aliases_key on public.ancestor_aliases (ancestor_id, lower(alias));
create index ancestor_aliases_alias_idx on public.ancestor_aliases (lower(alias));

alter table public.ancestor_aliases enable row level security;

-- Читать можно то же, что и самого предка: только у предков, которые стоят на опубликованной схеме.
create policy "ancestor aliases public read" on public.ancestor_aliases
  for select to anon, authenticated
  using (exists (select 1 from public.ancestors a where a.id = ancestor_id));
create policy "ancestor aliases admin" on public.ancestor_aliases
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.ancestor_aliases to anon;
grant select, insert, update, delete on public.ancestor_aliases to authenticated;
grant all on public.ancestor_aliases to service_role;
