-- Этап 3 «Моя линия»: личная мужская линия пользователя (от него вверх по отцу).
-- Видит и меняет только владелец. Таблиц привязки к роду (user_lineage_links) и совпадений
-- (kinship_matches) здесь нет: они появятся на следующем этапе.

create table public.user_lineage_people (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  generation    smallint not null check (generation between 0 and 40), -- 0 = сам пользователь, 1 = отец, ...
  given_name    text not null check (char_length(btrim(given_name)) between 1 and 60),
  patronymic    text check (char_length(patronymic) <= 60),
  birth_year    smallint check (birth_year between 1500 and 2100),
  death_year    smallint check (death_year between 1500 and 2100),
  is_living     boolean not null default false,
  place         text check (char_length(place) <= 120),   -- город или село, без адреса
  note          text check (char_length(note) <= 300),
  evidence_kind text check (evidence_kind in ('archive', 'family_memory', 'document')),
  evidence_url  text check (evidence_url ~ '^https://' and char_length(evidence_url) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, generation),
  check (death_year is null or birth_year is null or death_year >= birth_year),
  check (not (is_living and death_year is not null))
);

comment on table public.user_lineage_people is
  'Личная линия пользователя. Только владелец. Живые (правило pravila-ironkarta.md, п. 4) никому, кроме владельца, не показываются.';

-- Правило «жив» (pravila-ironkarta.md, п. 4): отмечено «жив» ИЛИ нет года смерти и
-- (нет года рождения или человеку меньше 100 лет). Для будущих показов другим участникам.
create function public.lineage_person_is_living(p public.user_lineage_people)
returns boolean
language sql stable
set search_path = ''
as $$
  select p.is_living
      or (p.death_year is null
          and (p.birth_year is null
               or extract(year from now())::int - p.birth_year < 100));
$$;

create function public.user_lineage_people_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.owner_id := old.owner_id; -- владельца строки сменить нельзя
  return new;
end;
$$;

create trigger user_lineage_people_touch
  before update on public.user_lineage_people
  for each row execute function public.user_lineage_people_touch();

alter table public.user_lineage_people enable row level security;

-- Только владелец: читать, добавлять, менять, удалять свои строки.
create policy ulp_owner_select on public.user_lineage_people
  for select to authenticated using (owner_id = (select auth.uid()));
create policy ulp_owner_insert on public.user_lineage_people
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy ulp_owner_update on public.user_lineage_people
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy ulp_owner_delete on public.user_lineage_people
  for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.user_lineage_people from public, anon;
grant select, insert, update, delete on public.user_lineage_people to authenticated;

revoke all on function public.lineage_person_is_living(public.user_lineage_people) from public, anon;
grant execute on function public.lineage_person_is_living(public.user_lineage_people) to authenticated;
revoke all on function public.user_lineage_people_touch() from public, anon, authenticated;
