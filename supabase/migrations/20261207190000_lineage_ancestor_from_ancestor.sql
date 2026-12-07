-- Связь «предок от предка»: Золо, Магка, Толпар и Царак — сыновья Сахага (Гутнов, 2012, с. 236).
-- Схема рода ставит такого отца в центр, а сыновей вокруг. Остальные формы связей не меняются.
alter table public.lineage_claims drop constraint lineage_claims_shape;
alter table public.lineage_claims add constraint lineage_claims_shape check (
  ((relation = 'descends_from') and (subject_ancestor_id is null) and (object_family_id is null)
    and ((object_ancestor_id is not null) or ((object_name is not null) and (status = any (array['draft', 'rejected'])))))
  or ((relation = 'descends_from') and (subject_ancestor_id is not null) and (subject_family_id is null)
    and (object_ancestor_id is null) and (object_family_id is not null))
  or ((relation = 'descends_from') and (subject_ancestor_id is not null) and (subject_family_id is null)
    and (object_ancestor_id is not null) and (object_family_id is null))
  or ((relation = 'branched_from') and (subject_ancestor_id is null) and (object_ancestor_id is null))
  or ((relation = 'sibling_of') and (((subject_ancestor_id is not null) and (object_ancestor_id is not null))
    or ((subject_ancestor_id is null) and (object_ancestor_id is null))))
  or ((relation = 'related_unspecified') and (subject_ancestor_id is null) and (object_ancestor_id is null))
);
