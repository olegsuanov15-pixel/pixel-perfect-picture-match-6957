-- Проверка RLS «Моей линии»: второй пользователь не видит и не меняет чужую линию.
-- Всё выполняется в одном DO-блоке, который в конце бросает исключение с отчётом,
-- поэтому ни одна строка не сохраняется. Роль и claims ставятся так же, как это делает PostgREST.
do $test$
declare
  a uuid; b uuid; n int; report text := ''; ok boolean := true;
  person uuid;
begin
  select id into a from auth.users order by created_at limit 1;
  select id into b from auth.users where id <> a order by created_at limit 1;
  if a is null or b is null then raise exception 'RLS-TEST: нужно два пользователя'; end if;

  -- A записывает свою линию
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.user_lineage_people (generation, given_name, is_living) values (0, 'Тест', true), (1, 'Тест-отец', true)
    returning id into person;
  select count(*) into n from public.user_lineage_people; report := report || format('A видит своих: %s; ', n);
  if n <> 2 then ok := false; end if;
  -- A не может записать строку от имени B
  begin
    insert into public.user_lineage_people (owner_id, generation, given_name) values (b, 0, 'Подлог');
    ok := false; report := report || 'A записал за B!; ';
  exception when insufficient_privilege or check_violation then report := report || 'A за B: отказ; '; end;

  -- B
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.user_lineage_people where owner_id = a; report := report || format('B видит строк A: %s; ', n);
  if n <> 0 then ok := false; end if;
  update public.user_lineage_people set given_name = 'Взлом' where owner_id = a; get diagnostics n = row_count;
  report := report || format('B изменил строк A: %s; ', n); if n <> 0 then ok := false; end if;
  delete from public.user_lineage_people where owner_id = a; get diagnostics n = row_count;
  report := report || format('B удалил строк A: %s; ', n); if n <> 0 then ok := false; end if;
  select count(*) into n from public.user_lineage_people p where public.lineage_person_is_living(p) and p.owner_id = a;
  report := report || format('B через lineage_person_is_living: %s; ', n); if n <> 0 then ok := false; end if;

  -- гость
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin
    select count(*) into n from public.user_lineage_people; ok := false; report := report || format('гость прочитал %s!; ', n);
  exception when insufficient_privilege then report := report || 'гость: нет доступа; '; end;

  -- A видит, что его строки целы
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.user_lineage_people where given_name in ('Тест', 'Тест-отец'); report := report || format('у A после атак: %s', n);
  if n <> 2 then ok := false; end if;
  execute 'reset role';

  raise exception 'RLS-TEST %: %', case when ok then 'PASS' else 'FAIL' end, report;
end
$test$;
