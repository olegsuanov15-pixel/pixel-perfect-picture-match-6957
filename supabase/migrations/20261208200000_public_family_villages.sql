-- Переключение сайта на таблицы сёл (решение владельца 8.12.2026, вечер, п. 8 и 9).
-- Таблицы сёл остаются закрытыми (читает только админ). Публике одна узкая функция: сёла одной фамилии.
-- Наружу: село (название, уточнение, вид, точка на карте), источник и страница, дворы по переписям 1863 и 1886
-- (год, том, страницы, дворы, название села в переписи). Имён людей в выдаче нет: поля переписи перечислены явно.
-- П. 9: связи «сайт, источник не указан» без подтверждения переписью наружу не отдаются (скрыты, не удалены).
-- Таблицы и данные не меняются.

create or replace function public.public_family_villages(_family_id uuid)
returns table (
  village_id uuid,
  name text,
  qualifier text,
  kind text,
  lat double precision,
  lon double precision,
  sources jsonb,
  census_dvory int,
  census jsonb
)
language sql stable security definer set search_path = public as $$
  with fv as (
    select * from public.family_villages
    where family_id = _family_id
      and (source <> 'сайт, источник не указан' or census_confirmed)
  )
  select v.id, v.name, v.qualifier, v.kind, v.lat, v.lon,
    coalesce((select jsonb_agg(distinct jsonb_build_object('source', x.source, 'page', x.page))
              from fv x where x.village_id = v.id and x.source not in ('перепись', 'сайт, источник не указан')), '[]'::jsonb),
    coalesce((select sum((c->>'дворы')::int) from fv x, jsonb_array_elements(x.census) c where x.village_id = v.id), 0)::int,
    coalesce((select jsonb_agg(jsonb_build_object('год', c->'год', 'том', c->'том', 'страницы', c->'страницы',
                                                  'дворы', c->'дворы', 'село в переписи', c->'село в переписи')
                               order by c->>'год')
              from fv x, jsonb_array_elements(x.census) c where x.village_id = v.id), '[]'::jsonb)
  from public.villages v
  where v.id in (select village_id from fv);
$$;

revoke all on function public.public_family_villages(uuid) from public;
grant execute on function public.public_family_villages(uuid) to anon, authenticated;
comment on function public.public_family_villages(uuid) is 'Сёла фамилии для страницы: село, источник, дворы по переписям; без имён людей; сёла без источника скрыты. Таблицы сёл закрыты.';
