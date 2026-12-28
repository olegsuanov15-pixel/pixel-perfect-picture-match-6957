-- Одно написание может принадлежать нескольким фамилиям (решение владельца 27.12.2026).
-- Пример: «Меладзе» у Дряевых (Челехсаты, с. 869, 871, 891) и у Мелаевых (Челехсаты, с. 869).
-- Написание больше не перекидывается с фамилии на фамилию молча; если по написанию выходит больше одной
-- фамилии, человек выбирает сам (ввод фамилии в профиле и адрес с таким написанием).
-- Бэкап: ~/ironkarta-backups/napisaniya-2812/ (family_aliases.json, families.json, profiles.json, book_facts_nofamily.json; первый 27.12 в napisaniya-2712).
-- Откат: ~/ironkarta-backups/napisaniya-2812/otkat.sql.

-- 1. Ключ: пара «написание + фамилия».
ALTER TABLE public.family_aliases DROP CONSTRAINT family_aliases_pkey;
ALTER TABLE public.family_aliases ADD CONSTRAINT family_aliases_pkey PRIMARY KEY (alias, family_id);
CREATE INDEX IF NOT EXISTS family_aliases_family_id_idx ON public.family_aliases (family_id);

-- 2. Определение фамилии: одна фамилия по написанию как раньше; несколько — не выбираем сами.
CREATE OR REPLACE FUNCTION public.resolve_family(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result uuid; k text:=public.family_key(_name); n int; BEGIN
 IF k='' OR length(_name)>100 THEN RAISE EXCEPTION 'Укажите фамилию'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('family-resolution'));
 SELECT count(DISTINCT family_id) INTO n FROM public.family_aliases WHERE alias_key=k;
 IF n=1 THEN
  SELECT family_id INTO result FROM public.family_aliases WHERE alias_key=k ORDER BY alias LIMIT 1;
 ELSIF n>1 THEN
  -- Введено само название фамилии: оно сильнее написания.
  SELECT id INTO result FROM public.families WHERE canonical_key=k;
  IF result IS NULL THEN
   RAISE EXCEPTION 'Это написание есть у нескольких фамилий. Выберите свою.' USING HINT='family_ambiguous';
  END IF;
 END IF;
 IF result IS NULL THEN SELECT id INTO result FROM public.families WHERE canonical_key=k; END IF;
 IF result IS NULL THEN INSERT INTO public.families(name,slug,aliases,canonical_key) VALUES(public.canonical_family_name(_name),'family-'||gen_random_uuid(),ARRAY[trim(_name)],k) RETURNING id INTO result; END IF;
 INSERT INTO public.family_aliases(alias,family_id) VALUES(trim(_name),result) ON CONFLICT(alias,family_id) DO NOTHING;
 UPDATE public.families SET aliases=ARRAY(SELECT DISTINCT unnest(aliases||ARRAY[trim(_name)])) WHERE id=result;
 RETURN result;
END $function$;

-- 3. Варианты для выбора: фамилии, к которым ведёт написание, с источниками написания.
CREATE OR REPLACE FUNCTION public.family_candidates(_name text)
 RETURNS TABLE(family_id uuid, name text, slug text, sources text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 WITH k AS (SELECT public.family_key(_name) k),
 exact AS (SELECT f.id FROM public.families f, k WHERE f.canonical_key=k.k),
 hits AS (
  SELECT a.family_id, a.source FROM public.family_aliases a, k WHERE a.alias_key=k.k AND NOT EXISTS (SELECT 1 FROM exact)
  UNION ALL
  SELECT e.id, NULL FROM exact e
 )
 SELECT f.id, f.name, f.slug,
  coalesce(array_agg(DISTINCT regexp_replace(h.source,'^написание: ','')) FILTER (WHERE h.source IS NOT NULL), '{}')
 FROM hits h JOIN public.families f ON f.id=h.family_id
 GROUP BY f.id, f.name, f.slug
 ORDER BY count(h.source) DESC, f.name;
$function$;
GRANT EXECUTE ON FUNCTION public.family_candidates(text) TO anon, authenticated;

-- 4. Склейка: совпадение написания у основной фамилии не ломает ключ, чужое написание не отбирается.
CREATE OR REPLACE FUNCTION public.merge_families(_source uuid, _target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE src public.families; dst public.families; BEGIN
 IF session_user <> 'postgres' AND auth.role() IS DISTINCT FROM 'service_role' AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Нет прав администратора'; END IF;
 IF _source=_target THEN RAISE EXCEPTION 'Выберите другую основную фамилию'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('family-resolution'));
 SELECT * INTO src FROM public.families WHERE id=_source FOR UPDATE;
 SELECT * INTO dst FROM public.families WHERE id=_target FOR UPDATE;
 IF src.id IS NULL OR dst.id IS NULL THEN RAISE EXCEPTION 'Фамилия не найдена'; END IF;
 UPDATE public.map_points SET family_id=_target WHERE family_id=_source;
 UPDATE public.participant_marks SET family_id=_target WHERE family_id=_source;
 UPDATE public.surname_cards SET family_id=_target WHERE family_id=_source;
 UPDATE public.family_histories SET family_id=_target WHERE family_id=_source;
 UPDATE public.story_submissions SET family_id=_target WHERE family_id=_source;
 UPDATE public.profiles SET family_id=_target,family_name=dst.name WHERE family_id=_source OR public.family_key(family_name)=public.family_key(src.name);
 DELETE FROM public.family_aliases s WHERE s.family_id=_source AND EXISTS (SELECT 1 FROM public.family_aliases t WHERE t.family_id=_target AND t.alias=s.alias);
 UPDATE public.family_aliases SET family_id=_target WHERE family_id=_source;
 INSERT INTO public.family_aliases(alias,family_id) SELECT a,_target FROM unnest(array[src.name,src.slug]||src.aliases) a ON CONFLICT(alias,family_id) DO NOTHING;
 INSERT INTO public.family_details(family_id,home_villages,region,progenitor,related_family_ids,related_family_names)
 SELECT _target,home_villages,region,progenitor,related_family_ids,related_family_names FROM public.family_details WHERE family_id=_source
 ON CONFLICT(family_id) DO UPDATE SET home_villages=ARRAY(SELECT DISTINCT unnest(public.family_details.home_villages||excluded.home_villages)), region=concat_ws(' · ',nullif(public.family_details.region,''),nullif(excluded.region,'')), progenitor=concat_ws(' · ',nullif(public.family_details.progenitor,''),nullif(excluded.progenitor,'')), related_family_ids=ARRAY(SELECT DISTINCT unnest(public.family_details.related_family_ids||excluded.related_family_ids)), related_family_names=ARRAY(SELECT DISTINCT unnest(public.family_details.related_family_names||excluded.related_family_names));
 DELETE FROM public.family_details WHERE family_id=_source;
 UPDATE public.family_details SET related_family_ids=ARRAY(SELECT DISTINCT CASE WHEN x=_source THEN _target ELSE x END FROM unnest(related_family_ids) x),related_family_names=ARRAY(SELECT DISTINCT CASE WHEN public.family_key(x)=public.family_key(src.name) THEN dst.name ELSE x END FROM unnest(related_family_names) x);
 UPDATE public.families SET aliases=ARRAY(SELECT DISTINCT unnest(aliases||src.aliases||array[src.name,src.slug])) WHERE id=_target;
 DELETE FROM public.families WHERE id=_source;
END $function$;

-- 5. Поиск id по точному написанию: только если написание ведёт к одной фамилии.
CREATE OR REPLACE FUNCTION public.resolve_family_id(n text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select coalesce((select id from families where name=n limit 1),
   (select (array_agg(distinct family_id))[1] from family_aliases where alias=n having count(distinct family_id)=1));
$function$;

-- 6. Основы для поиска упоминаний: написание, общее для нескольких фамилий, ни одной из них не приписывается.
CREATE OR REPLACE FUNCTION public.family_search_stems()
 RETURNS TABLE(family_id uuid, stem text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 SELECT DISTINCT x.fid, x.stem FROM (
   SELECT f.id fid, regexp_replace(trim(f.name),'(ы|и|а|ая)$','') stem FROM public.families f
   UNION ALL
   SELECT a.family_id, regexp_replace(trim(a.alias),'(ы|и|а|ая)$','') FROM public.family_aliases a
   WHERE NOT EXISTS (SELECT 1 FROM public.family_aliases b WHERE b.alias_key=a.alias_key AND b.family_id<>a.family_id)
 ) x WHERE x.stem ~ '^[А-ЯЁа-яё-]+$' AND length(x.stem)>=4;
$function$;
