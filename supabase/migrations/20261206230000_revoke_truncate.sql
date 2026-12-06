-- TRUNCATE очищает таблицу целиком и не проверяет RLS. Сайт им не пользуется (через API сайта его
-- не вызвать), но право есть у anon и authenticated почти на всех таблицах public — снимаем.
-- Остальные права (select/insert/update/delete) не меняются; service_role и postgres не трогаем.

do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('revoke truncate on table public.%I from anon, authenticated', t.relname);
  end loop;
end
$$;

-- Новые таблицы, которые создаёт роль postgres (наши миграции), больше не получают TRUNCATE.
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon, authenticated;
