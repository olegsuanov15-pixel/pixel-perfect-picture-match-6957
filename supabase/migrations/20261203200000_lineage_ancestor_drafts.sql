-- Черновик «потомки предка» (descends_from) может ссылаться на предка только по имени,
-- пока предка нет в таблице ancestors: «От Калока произошли фамилии …», «Сыновья Будзи основали …».
-- Одобрить такой черновик нельзя: автопроверка object_exists ложна, триггер не пропустит approved,
-- а ограничение lineage_claims_one_object допускает объект без ссылки только у draft и rejected.
-- Предка создаёт администратор кнопкой «создать предка» в очереди; черновики с этим именем получают ссылку.

alter table public.lineage_claims drop constraint lineage_claims_shape;
alter table public.lineage_claims add constraint lineage_claims_shape check (
     (relation = 'descends_from' and subject_ancestor_id is null and object_family_id is null
      and (object_ancestor_id is not null
           or (object_name is not null and status in ('draft', 'rejected'))))
  or (relation = 'branched_from' and subject_ancestor_id is null and object_ancestor_id is null)
  or (relation = 'sibling_of' and ((subject_ancestor_id is not null and object_ancestor_id is not null)
                                or (subject_ancestor_id is null and object_ancestor_id is null)))
  or (relation = 'related_unspecified' and subject_ancestor_id is null and object_ancestor_id is null)
);
