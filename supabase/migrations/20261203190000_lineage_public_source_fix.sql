-- Исправление 20261203180000_lineage_drafts: правила публичного чтения lineage_claims и ancestors
-- обращались к закрытой таблице source_documents, и у гостя чтение падало (permission denied),
-- из-за чего страницы фамилий не открывались. Проверку источника выполняет функция с правами владельца;
-- сама библиотека (source_documents, source_pages) остаётся закрытой.
create or replace function public.lineage_source_is_public(_card uuid, _document uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from surname_cards c where c.id = _card and c.status = 'published')
      or exists (select 1 from source_documents d where d.id = _document and d.status = 'ready');
$$;
revoke all on function public.lineage_source_is_public(uuid, uuid) from public;
grant execute on function public.lineage_source_is_public(uuid, uuid) to anon, authenticated, service_role;

drop policy "lineage claims public read" on public.lineage_claims;
create policy "lineage claims public read" on public.lineage_claims
  for select to anon, authenticated
  using (status = 'approved' and public.lineage_source_is_public(source_card_id, source_document_id));

drop policy "ancestors public read" on public.ancestors;
create policy "ancestors public read" on public.ancestors
  for select to anon, authenticated
  using (exists (
    select 1 from public.lineage_claims l
    where l.status = 'approved'
      and (l.subject_ancestor_id = ancestors.id or l.object_ancestor_id = ancestors.id)
      and public.lineage_source_is_public(l.source_card_id, l.source_document_id)));
