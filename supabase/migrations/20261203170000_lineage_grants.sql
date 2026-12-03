-- Права на новые таблицы родословной. Без них правила доступа (RLS) не работают:
-- в проекте новые таблицы не получают права для anon/authenticated автоматически.
-- Что именно видно и кто пишет, по-прежнему решают правила из 20261203160000_lineage_claims.sql:
-- публично только одобренные связи с опубликованной карточкой, писать может только админ.
grant select on public.lineage_claims, public.ancestors to anon;
grant select, insert, update, delete on public.lineage_claims, public.ancestors to authenticated;
grant all on public.lineage_claims, public.ancestors to service_role;
