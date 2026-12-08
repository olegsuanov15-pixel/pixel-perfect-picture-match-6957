-- Известные представители фамилии (правила, п. 4): только Челехсаты «Осетия и осетины» и Гутнов,
-- только исторические и публичные лица, только то, за что человек известен, строго по книге;
-- кто назван в книге из-за суда или преступления, не попадает. Блок на сайте появится позже;
-- до проверки строки в статусе draft и публично не читаются.
create table public.notable_people (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person text not null check (length(btrim(person)) between 1 and 200),
  years text check (years is null or length(years) <= 40),
  about text not null check (length(btrim(about)) between 1 and 600),
  quote text not null check (length(btrim(quote)) between 1 and 2000),
  source_document_id uuid not null references public.source_documents(id) on delete restrict,
  source_page_index int not null check (source_page_index > 0),
  page text not null check (length(btrim(page)) between 1 and 20),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  created_at timestamptz not null default now()
);
create unique index notable_people_key on public.notable_people (family_id, lower(person), source_document_id);
create index notable_people_family on public.notable_people (family_id);

alter table public.notable_people enable row level security;
create policy "notable people public read" on public.notable_people
  for select to anon, authenticated using (status = 'published');
create policy "notable people admin" on public.notable_people
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.notable_people to anon;
grant select, insert, update, delete on public.notable_people to authenticated;
grant all on public.notable_people to service_role;
