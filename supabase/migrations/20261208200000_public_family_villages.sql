-- Переключение сайта на таблицы сёл (очередь владельца, п. 8, 8.12.2026). НЕ ПРИМЕНЕНА: ждёт «да» владельца.
-- Таблицы сёл остаются закрытыми (читает только админ). Публике — одна узкая функция: сёла одной фамилии
-- с источником, страницей, видом села, координатами и числом дворов по переписям (без имён людей).
-- Сёла без источника («сайт, источник не указан» без подтверждения переписью) функция отдаёт с пометкой
-- unsourced = true: сайт их пока показывает как раньше, скрытие отдельным решением (docs/sela-bez-istochnika.md).
-- Таблицы не меняются, данные не меняются: резервная копия не нужна.

create or replace function public.public_family_villages(_family_id uuid)
returns table (
  village_id uuid,
  name text,
  qualifier text,
  kind text,
  lat double precision,
  lon double precision,
  sources jsonb,      -- [{source, page}] по книгам и сайтам, без «сайт, источник не указан»
  census_dvory int,   -- сумма дворов по переписям 1863 и 1886
  census jsonb,       -- [{год, том, страницы, дворы}] без имён людей
  unsourced boolean   -- ни книги, ни сайта, ни переписи
)
language sql stable security definer set search_path = public as $$
  select v.id, v.name, v.qualifier, v.kind, v.lat, v.lon,
    coalesce(jsonb_agg(distinct jsonb_build_object('source', fv.source, 'page', fv.page))
      filter (where fv.source not in ('перепись', 'сайт, источник не указан')), '[]'::jsonb),
    coalesce(sum((c->>'дворы')::int), 0)::int,
    coalesce(jsonb_agg(c - 'имена') filter (where c is not null), '[]'::jsonb),
    bool_and(fv.source = 'сайт, источник не указан' and not fv.census_confirmed)
  from public.family_villages fv
  join public.villages v on v.id = fv.village_id
  left join lateral jsonb_array_elements(fv.census) c on true
  where fv.family_id = _family_id
  group by v.id;
$$;

revoke all on function public.public_family_villages(uuid) from public;
grant execute on function public.public_family_villages(uuid) to anon, authenticated;
comment on function public.public_family_villages(uuid) is 'Сёла фамилии для страницы: источник, дворы по переписям; без имён людей. Таблицы сёл остаются закрытыми.';
