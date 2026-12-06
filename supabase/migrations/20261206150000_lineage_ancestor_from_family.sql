-- Связь «предок от фамилии»: «Суанов Загой …» — Загой от Суановых (Гутнов, с. 365).
-- descends_from теперь допускает два вида: фамилия от предка (как было) и предок от фамилии.
-- Проверки, ключ черновика и правило публичного чтения ancestors подходят без изменений.
-- Применено 2026-12-06 по «да» владельца; копия до: ~/ironkarta-backups/2026-12-06-lineage_claims-before-ancestor-from-family.json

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
