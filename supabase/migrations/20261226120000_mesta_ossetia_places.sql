-- Места в отметках карты (задание 26.12.2026, docs/otchet-2026-12-26-mesta.md).
-- 1. Справочник мест Южной и Северной Осетии: Nominatim ведёт Южную Осетию как часть Грузии
--    и «Южная Осетия, Цхинвал» там не находится. Заполняется отдельно: scripts/mesta/ossetia-places.sql.
-- 2. Исходный текст участника в отметке хранится отдельно от страны и города, которые правит модератор.

create table public.ossetia_places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  aliases text[] not null default '{}',
  latitude double precision not null check (latitude between 41.5 and 44.5),
  longitude double precision not null check (longitude between 43.0 and 45.5),
  kind text not null check (kind in ('city', 'town', 'village', 'hamlet')),
  region text not null check (region in ('Южная Осетия', 'Северная Осетия')),
  sources text[] not null check (cardinality(sources) > 0),
  created_at timestamptz not null default now()
);
comment on table public.ossetia_places is
  'Места Осетии для координат отметок: villages, OpenStreetMap (ODbL), GeoNames (CC BY 4.0). Сборщик scripts/mesta/build-places.py.';

alter table public.ossetia_places enable row level security;
-- Названия и координаты сёл открыты: личных данных тут нет. Писать может только сервер (service_role).
create policy "ossetia_places readable" on public.ossetia_places for select to anon, authenticated using (true);
grant select on public.ossetia_places to anon, authenticated;

alter table public.map_points
  add column country_original text,
  add column city_original text;
comment on column public.map_points.country_original is 'Страна, как её написал участник. Исправления страны её не меняют.';
comment on column public.map_points.city_original is 'Город, как его написал участник. «Принять исправление» его не меняет.';

-- У уже введённых отметок исходный текст = то, что записано сейчас (до исправлений по заданию 26.12).
-- Страна, город, координаты и статус при этом не меняются.
update public.map_points set country_original = country, city_original = city where country_original is null;

-- Новая отметка без явно переданного исходного текста получает его из страны и города.
create or replace function public.map_points_keep_original()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  new.country_original := coalesce(new.country_original, new.country);
  new.city_original := coalesce(new.city_original, new.city);
  return new;
end;
$$;

create trigger map_points_keep_original
  before insert on public.map_points
  for each row execute function public.map_points_keep_original();
