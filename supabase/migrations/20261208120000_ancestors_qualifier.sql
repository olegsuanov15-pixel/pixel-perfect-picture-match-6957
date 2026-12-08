-- Уточнение у предков-тёзок (решение владельца 8.12.2026): «Цмити (у Басаевых)».
-- Имя остаётся как в источнике; уточнение берётся из источника (род, село, ущелье),
-- иначе по фамилии, у которой предок стоит. Второй тёзка без уточнения запрещён.
-- Резервная копия: ~/ironkarta-backups/ancestors_before_qualifier_2026-12-08.json

alter table public.ancestors add column if not exists qualifier text;
alter table public.ancestors add constraint ancestors_qualifier_not_blank
  check (qualifier is null or btrim(qualifier) <> '');
alter table public.ancestors add column if not exists label text
  generated always as (name || coalesce(' (' || qualifier || ')', '')) stored;

-- Тёзки, которые уже есть в базе (Гутнов, 2012; страницы по связям).
update public.ancestors set qualifier = 'из Кусагонта' where id = '4edf53c8-155f-490c-960e-eedae4ee8447';
update public.ancestors set name = 'Цахил', qualifier = 'из Царазонов' where id = 'a2366433-d3e6-4df7-8ab3-296618378480';
update public.ancestors set qualifier = 'у Кариухоха' where id = 'acaf0445-a3e7-4229-a1e4-844040df970f';   -- Цмити, с. 90
update public.ancestors set qualifier = 'у Бугаевых' where id = '9303b612-4d24-456e-bc2f-c5aa19f67b26';    -- Цмити, с. 107
update public.ancestors set qualifier = 'у Басаевых' where id = '54c82098-30bc-4b17-9a40-7e66433abed8';    -- Цмити, с. 199–200
update public.ancestors set qualifier = 'у Хаевых' where id in ('6fc46c9c-e089-4e98-8668-d7de61f6df81',      -- Сата, с. 130
                                                               'a3556d83-a40c-408f-bf50-e5663c64bc9c');     -- Бузар, с. 130
update public.ancestors set qualifier = 'из Лезгора' where id in ('42784285-2692-463f-9c18-084758b597e6',    -- Сата, с. 78
                                                                 'cb2ea8fc-d0cc-4c02-8ac3-a8d57709f8ce');   -- Бузар, с. 78
update public.ancestors set qualifier = 'у Кантемировых' where id = '64889a08-7af9-4230-8e9d-78d85fdf2e30'; -- Кантемир, с. 374
update public.ancestors set qualifier = 'у Кабалоевых' where id = '7fea4d40-505d-422c-9364-b956f843901d';   -- Кантемир, с. 238

create unique index ancestors_name_qualifier_key
  on public.ancestors (lower(name), coalesce(lower(qualifier), ''));

-- Второй (и каждый следующий) тёзка обязан иметь уточнение.
create or replace function public.ancestors_namesake_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.qualifier is null and exists (
    select 1 from public.ancestors a where lower(a.name) = lower(new.name) and a.id <> new.id
  ) then
    raise exception 'Предок «%» уже есть: у тёзки нужно уточнение (род, село или «у Фамилии»)', new.name;
  end if;
  return new;
end
$$;

create trigger ancestors_namesake_guard
  before insert or update of name, qualifier on public.ancestors
  for each row execute function public.ancestors_namesake_guard();

comment on column public.ancestors.qualifier is
  'Уточнение тёзки: из источника (род, село, ущелье) или «у Фамилии». На схеме не показывается: имя как в источнике.';
