-- ПРЕДЛОЖЕНИЕ, НЕ ПРИМЕНЕНО. Применять только после резервной копии lineage_claims и «да» владельца;
-- перед применением перенести в supabase/migrations/ с актуальной меткой времени.
--
-- Связь «предок от фамилии»: «Суанов Загой …» — Загой от Суановых (Гутнов, с. 365).
-- Сейчас lineage_claims_shape разрешает descends_from только «фамилия от предка»
-- (subject — фамилия, object — предок). Добавляется второй вид descends_from:
-- subject — предок, object — фамилия. Остальные виды связей не меняются.
--
-- Что не меняется:
--   * lineage_claim_checks / триггер одобрения: subject_exists и object_exists уже считают
--     num_nonnulls(…family_id, …ancestor_id) и подходят для этой пары;
--   * draft_key: coalesce(subject_family_id, subject_ancestor_id, …) уже покрывает предка-субъекта;
--   * правило публичного чтения ancestors: предок виден, если есть одобренная связь, где он
--     subject_ancestor_id или object_ancestor_id, — подходит без изменений;
--   * интерфейс: buildLineage (src/lib/lineage.ts) уже строит цепочку Суановы → Загой → Дзагоевы
--     и сливает с ней прямую связь «Дзагоевы от Суановых».

begin;

alter table public.lineage_claims drop constraint lineage_claims_shape;
alter table public.lineage_claims add constraint lineage_claims_shape check (
     -- фамилия от предка (как было)
     (relation = 'descends_from' and subject_ancestor_id is null and object_family_id is null
      and (object_ancestor_id is not null
           or (object_name is not null and status in ('draft', 'rejected'))))
     -- предок от фамилии (новое): Загой от Суановых
  or (relation = 'descends_from' and subject_ancestor_id is not null and subject_family_id is null
      and object_ancestor_id is null and object_family_id is not null)
  or (relation = 'branched_from' and subject_ancestor_id is null and object_ancestor_id is null)
  or (relation = 'sibling_of' and ((subject_ancestor_id is not null and object_ancestor_id is not null)
                                or (subject_ancestor_id is null and object_ancestor_id is null)))
  or (relation = 'related_unspecified' and subject_ancestor_id is null and object_ancestor_id is null)
);

-- Предок не может происходить от двух фамилий в одной версии без источника на каждую — это
-- обеспечивает модерация; отдельного ограничения не добавляется.

commit;

-- После применения (отдельное «да», это правка данных): черновик «Загой от Суановых».
-- insert into public.lineage_claims
--   (subject_ancestor_id, relation, object_family_id, source_card_id, quote, page, origin, status)
-- values ('796c7412-8c27-4dbb-a1a9-58f7976f22d7',  -- Загой
--         'descends_from',
--         '2a303084-b9c1-4c92-a77a-e96f0768b8b0',  -- Суановы
--         '640d2dbe-052a-4212-9d22-263da88be211',  -- Гутнов, «Осетинские фамилии», 2012
--         'Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых', '365', 'admin', 'draft');
