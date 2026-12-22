-- Города карты считает сама база (задание владельца 22.12.2026).
-- Отметки не меняются и не удаляются. Гость по-прежнему видит только одобренные
-- отметки с согласием и без скрытого профиля, как в public_map_points.
-- Одна строка — одна фамилия в одном городе, а не каждый человек.
-- point_id заполнен, только если у этой фамилии в городе ровно одна отметка
-- (старая ссылка и кнопка «написать»). city_point_id — если в городе одна отметка вообще.
-- Широта и долгота — среднее по отметкам города, у которых есть обе координаты.
-- _family_id пустой: все города. Иначе только эта фамилия (страница рода).
-- Применяется только после «да» владельца.

create index if not exists map_points_public_place_idx
  on public.map_points (country, city, family_id)
  where status = 'approved' and consent_to_publish;

create function public.public_map_city_families(_family_id uuid default null)
returns table (
  country text,
  city text,
  family_id uuid,
  mark_count bigint,
  point_id uuid,
  latitude double precision,
  longitude double precision,
  city_mark_count bigint,
  city_point_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible as (
    select m.id, m.family_id, m.country, m.city, m.latitude, m.longitude
    from public.map_points m
    where m.status = 'approved'
      and m.consent_to_publish
      and (
        m.user_id is null
        or exists (
          select 1
          from public.profiles p
          where p.id = m.user_id
            and p.show_on_map
        )
      )
      and (_family_id is null or m.family_id = _family_id)
  ),
  by_family as (
    select
      v.country,
      v.city,
      v.family_id,
      count(*)::bigint as mark_count,
      case when count(*) = 1 then (array_agg(v.id order by v.id))[1] else null end as point_id,
      sum(v.latitude) filter (
        where v.latitude is not null and v.longitude is not null
      ) as lat_sum,
      sum(v.longitude) filter (
        where v.latitude is not null and v.longitude is not null
      ) as lng_sum,
      count(*) filter (
        where v.latitude is not null and v.longitude is not null
      ) as located
    from visible v
    group by v.country, v.city, v.family_id
  )
  select
    b.country,
    b.city,
    b.family_id,
    b.mark_count,
    b.point_id,
    (sum(b.lat_sum) over w) / nullif(sum(b.located) over w, 0) as latitude,
    (sum(b.lng_sum) over w) / nullif(sum(b.located) over w, 0) as longitude,
    sum(b.mark_count) over w as city_mark_count,
    case when sum(b.mark_count) over w = 1 then b.point_id else null end as city_point_id
  from by_family b
  window w as (partition by b.country, b.city)
  order by b.country, b.city nulls first, b.family_id
$$;

revoke all on function public.public_map_city_families(uuid) from public;
grant execute on function public.public_map_city_families(uuid) to anon, authenticated, service_role;

comment on function public.public_map_city_families(uuid) is
  'Публичные города карты: одна строка на фамилию в городе, только одобренные отметки с согласием и видимым профилем. Координаты — среднее по городу. point_id только при одной отметке фамилии в городе.';
