-- Нормативные сёла (решение владельца 8.12.2026): таблицы сёл, их названий и связки «фамилия — село»
-- с отметкой «подтверждено переписью». Заполняются переписями (scripts/razbor/zapis_sel.py).
-- Сайт пока читает сёла по-старому (family_details.home_villages); переключение отдельным шагом
-- после проверки. Поэтому чтение сейчас только админу. Новых таблиц других не трогает: резервная копия не нужна.

create table public.villages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  qualifier text check (qualifier is null or btrim(qualifier) <> ''),   -- ущелье, общество или приход у тёзок
  kind text not null default 'неизвестно' check (kind in ('живое', 'покинутое', 'неизвестно')),
  lat double precision check (lat is null or lat between 41 and 44.5),
  lon double precision check (lon is null or lon between 42.5 and 46.5),
  coord_source text,                                                    -- «Потерянная Осетия, объект N», «OSM»
  source text not null,                                                 -- откуда село взято в таблицу
  created_at timestamptz not null default now()
);
create unique index villages_name_qualifier_key on public.villages (lower(name), coalesce(lower(qualifier), ''));

create or replace function public.villages_namesake_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.qualifier is null and exists (
    select 1 from public.villages v where lower(v.name) = lower(new.name) and v.id <> new.id
  ) then
    raise exception 'Селение «%» уже есть: у одноимённого нужно уточнение (ущелье, общество, приход)', new.name;
  end if;
  return new;
end $$;
create trigger villages_namesake_guard before insert or update of name, qualifier on public.villages
  for each row execute function public.villages_namesake_guard();

create table public.village_aliases (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete cascade,
  alias text not null check (btrim(alias) <> ''),
  source text not null,                                                 -- где так написано (том переписи, книга, сайт)
  created_at timestamptz not null default now()
);
create unique index village_aliases_key on public.village_aliases (village_id, lower(alias));
create index village_aliases_alias_idx on public.village_aliases (lower(alias));

create table public.family_villages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  village_id uuid not null references public.villages(id) on delete restrict,
  source text not null,                                                 -- «Гутнов, 2012», «сайт, источник не указан», «перепись»
  page text,
  site_name text,                                                       -- как село записано в home_villages
  census jsonb not null default '[]'::jsonb,                            -- [{год, том, страницы, дворы, село в переписи}]
  census_confirmed boolean generated always as (jsonb_array_length(census) > 0) stored,
  created_at timestamptz not null default now(),
  unique (family_id, village_id, source)
);
create index family_villages_village_idx on public.family_villages (village_id);

alter table public.villages enable row level security;
alter table public.village_aliases enable row level security;
alter table public.family_villages enable row level security;

create policy "Админ читает сёла" on public.villages for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create policy "Админ читает названия сёл" on public.village_aliases for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
create policy "Админ читает сёла фамилий" on public.family_villages for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

revoke all on public.villages, public.village_aliases, public.family_villages from anon;
grant select on public.villages, public.village_aliases, public.family_villages to authenticated;

comment on table public.villages is 'Нормативные сёла: одно селение = одна запись. Сайт пока читает home_villages; переключение отдельным шагом.';
comment on table public.family_villages is 'Фамилия — село с источником; census = подтверждение переписью 1863/1886 (том, страницы, дворы, без имён людей).';
