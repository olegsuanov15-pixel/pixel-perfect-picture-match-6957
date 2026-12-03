-- Механика родословной, этап 1 (документ «Иронкарта: механика родословной и возможного родства»).
-- Предки-родоначальники, утверждения о родстве из источников, фамилии-заготовки.
-- Старые колонки family_details.parent_family_id / parent_source_card_id пока остаются:
-- их удаляет отдельная миграция после перевода кода на новые таблицы.

-- 1. Предки-родоначальники (люди): Суан, Даур, Мисик, Цаллаг.
create table public.ancestors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  village text check (village is null or length(btrim(village)) between 1 and 150),
  note text check (note is null or length(note) <= 1000),
  created_from_claim_id uuid,
  created_at timestamptz not null default now()
);

-- 2. Утверждения о родстве: одна связь = одно утверждение одного источника.
create table public.lineage_claims (
  id uuid primary key default gen_random_uuid(),
  subject_family_id uuid references public.families(id) on delete cascade,
  subject_ancestor_id uuid references public.ancestors(id) on delete cascade,
  relation text not null check (relation in ('descends_from', 'sibling_of', 'branched_from', 'related_unspecified')),
  object_family_id uuid references public.families(id) on delete cascade,
  object_ancestor_id uuid references public.ancestors(id) on delete cascade,
  source_card_id uuid not null references public.surname_cards(id) on delete restrict,
  quote text not null check (length(btrim(quote)) between 1 and 2000),
  page text check (page is null or length(btrim(page)) between 1 and 20),
  origin text not null default 'admin' check (origin in ('ai', 'participant', 'admin')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected', 'archived')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  reason text check (reason is null or length(reason) <= 1000),
  created_at timestamptz not null default now(),
  constraint lineage_claims_one_subject check (num_nonnulls(subject_family_id, subject_ancestor_id) = 1),
  constraint lineage_claims_one_object check (num_nonnulls(object_family_id, object_ancestor_id) = 1),
  constraint lineage_claims_not_self check (coalesce(subject_family_id, subject_ancestor_id) <> coalesce(object_family_id, object_ancestor_id)),
  -- Какие пары допустимы для каждого типа связи.
  constraint lineage_claims_shape check (
       (relation = 'descends_from' and object_ancestor_id is not null)
    or (relation = 'branched_from' and subject_family_id is not null and object_family_id is not null)
    or (relation = 'sibling_of' and ((subject_ancestor_id is not null and object_ancestor_id is not null)
                                  or (subject_family_id is not null and object_family_id is not null)))
    or (relation = 'related_unspecified' and subject_family_id is not null and object_family_id is not null)
  ),
  constraint lineage_claims_reviewed check (status = 'draft' or reviewed_at is not null),
  constraint lineage_claims_rejected_reason check (status <> 'rejected' or length(btrim(coalesce(reason, ''))) > 0)
);

create unique index lineage_claims_unique on public.lineage_claims (
  coalesce(subject_family_id, subject_ancestor_id), relation, coalesce(object_family_id, object_ancestor_id), source_card_id
);
create index lineage_claims_subject_family on public.lineage_claims (subject_family_id);
create index lineage_claims_object_family on public.lineage_claims (object_family_id);
create index lineage_claims_status on public.lineage_claims (status);

alter table public.ancestors
  add constraint ancestors_created_from_claim_fkey
  foreign key (created_from_claim_id) references public.lineage_claims(id) on delete set null;

-- 3. Фамилии-заготовки: известны только из источника, своих данных пока нет.
alter table public.families
  add column is_stub boolean not null default false,
  add column stub_source_claim_id uuid references public.lineage_claims(id) on delete set null,
  add constraint families_stub_needs_claim check (not is_stub or stub_source_claim_id is not null);

-- 4. Доступ: публично только одобренные связи с опубликованной карточкой; пишет только админ.
alter table public.ancestors enable row level security;
alter table public.lineage_claims enable row level security;

create policy "lineage claims public read" on public.lineage_claims
  for select to anon, authenticated
  using (status = 'approved' and exists (
    select 1 from public.surname_cards c where c.id = source_card_id and c.status = 'published'));
create policy "lineage claims admin" on public.lineage_claims
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

create policy "ancestors public read" on public.ancestors
  for select to anon, authenticated
  using (exists (
    select 1 from public.lineage_claims l join public.surname_cards c on c.id = l.source_card_id
    where l.status = 'approved' and c.status = 'published'
      and (l.subject_ancestor_id = ancestors.id or l.object_ancestor_id = ancestors.id)));
create policy "ancestors admin" on public.ancestors
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 5. Данные. Основной источник: карточка 640d2dbe… «Гутнов: Суан из Ксурта и его братья»
--    (Гутнов Ф. Х., Осетинские фамилии, 2012, с. 365), цитаты дословно из библиотеки источников.
--    Вторые записи о братьях и Ксурте: карточка 1230d913… «Четыре брата из Ксурта»
--    (Потерянная Осетия: Тли, lostosetia.ru/object/153), цитата дословно со страницы сайта.
do $$
declare
  card constant uuid := '640d2dbe-052a-4212-9d22-263da88be211';
  card_lost constant uuid := '1230d913-b09b-4dc3-84bd-c6f823d0393d';  -- lostosetia.ru/object/153
  q_lost constant text := 'Суановы - потомки четырех братьев: Суана, Даура, Мисика и Цаллага жили в селе Ксурт.';
  book constant uuid := 'fdb9ed6f-dbbe-49ec-a8ed-5bb515cc634a';  -- Осетинские фамилии, 2012
  suanovy constant uuid := '2a303084-b9c1-4c92-a77a-e96f0768b8b0';
  dzagoevy constant uuid := '2e62682e-f498-44f7-a848-67e896cb1082';
  parastaevy constant uuid := '4711a93f-8d48-4ea3-8821-e6a1af39ccc8';
  misikovy constant uuid := '43a62732-ce14-4787-b4f0-d734031f6b10';
  tsallagovy constant uuid := 'b3890007-7aaf-49e9-8de8-5ad343d74328';
  q_suan constant text := 'Туда из с. Ксурт Алагирского ущелья в поисках земли перебрался предок фамилии Суан.';
  q_brothers constant text := 'У него было три брата — Даур, Мисик и Цаллаг. Все они основали свои фамилии.';
  q_families constant text := 'Все они основали свои фамилии. Дауровы поселились в Даргавском ущелье, Цаллаговы — в Нижнем Унале, а Мисиковы ушли на равнину.';
  q_dzagoevy constant text := 'Суанов Загой поселился в Кемульти. От Загоя пошла фамилия Дзагоевых';
  q_parastaevy constant text := 'От Загоя пошла фамилия Дзагоевых, а позже от них выделились Парастаевы.';
  reviewed constant text := 'Этап 1 механики родословной: внесено по решению владельца, 3 декабря 2026.';
  page_text text;
  q text;
  daurovy uuid;
  a_suan uuid; a_daur uuid; a_misik uuid; a_tsallag uuid;
  c_suan uuid; c_daur_sib uuid; c_misik_sib uuid; c_tsallag_sib uuid; c_daurovy uuid;
begin
  -- Каждая цитата обязана дословно стоять на странице 365 (страница файла 364).
  select content_norm into page_text from public.source_pages where document_id = book and page_index = 364;
  foreach q in array array[q_suan, q_brothers, q_families, q_dzagoevy, q_parastaevy] loop
    if page_text is null or position(q in page_text) = 0 then
      raise exception 'Цитаты нет на с. 365: %', q;
    end if;
  end loop;
  if (select count(*) from public.surname_cards where id in (card, card_lost) and status = 'published') <> 2 then
    raise exception 'Карточка источника не опубликована';
  end if;

  insert into public.ancestors (name, village, note) values
    ('Суан', 'Ксурт', 'Предок Суановых. Перебрался из с. Ксурт Алагирского ущелья в с. Тли Туальского ущелья.')
    returning id into a_suan;
  -- Ксурт у братьев: по lostosetia (вторые записи ниже), Гутнов с. 365 называет Ксурт только у Суана.
  insert into public.ancestors (name, village, note) values ('Даур', 'Ксурт', 'Брат Суана, предок Дауровых.') returning id into a_daur;
  insert into public.ancestors (name, village, note) values ('Мисик', 'Ксурт', 'Брат Суана, предок Мисиковых.') returning id into a_misik;
  insert into public.ancestors (name, village, note) values ('Цаллаг', 'Ксурт', 'Брат Суана, предок Цаллаговых.') returning id into a_tsallag;

  -- Дауровы: фамилия-заготовка через общий резолвер фамилий (тот же путь, что у участников).
  daurovy := public.resolve_family('Дауровы');
  update public.families set slug = 'daurovy' where id = daurovy and slug like 'family-%';

  insert into public.lineage_claims (subject_family_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (suanovy, 'descends_from', a_suan, card, q_suan, '365', 'approved', now(), reviewed) returning id into c_suan;
  insert into public.lineage_claims (subject_ancestor_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (a_daur, 'sibling_of', a_suan, card, q_brothers, '365', 'approved', now(), reviewed) returning id into c_daur_sib;
  insert into public.lineage_claims (subject_ancestor_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (a_misik, 'sibling_of', a_suan, card, q_brothers, '365', 'approved', now(), reviewed) returning id into c_misik_sib;
  insert into public.lineage_claims (subject_ancestor_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (a_tsallag, 'sibling_of', a_suan, card, q_brothers, '365', 'approved', now(), reviewed) returning id into c_tsallag_sib;
  insert into public.lineage_claims (subject_family_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (daurovy, 'descends_from', a_daur, card, q_families, '365', 'approved', now(), reviewed) returning id into c_daurovy;
  insert into public.lineage_claims (subject_family_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (misikovy, 'descends_from', a_misik, card, q_families, '365', 'approved', now(), reviewed);
  insert into public.lineage_claims (subject_family_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (tsallagovy, 'descends_from', a_tsallag, card, q_families, '365', 'approved', now(), reviewed);
  -- Вторые записи: четыре брата жили в Ксурте (Потерянная Осетия, страница без номера).
  insert into public.lineage_claims (subject_ancestor_id, relation, object_ancestor_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (a_daur, 'sibling_of', a_suan, card_lost, q_lost, null, 'approved', now(), reviewed),
           (a_misik, 'sibling_of', a_suan, card_lost, q_lost, null, 'approved', now(), reviewed),
           (a_tsallag, 'sibling_of', a_suan, card_lost, q_lost, null, 'approved', now(), reviewed);
  -- Перенос связи из family_details.parent_family_id.
  insert into public.lineage_claims (subject_family_id, relation, object_family_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (dzagoevy, 'branched_from', suanovy, card, q_dzagoevy, '365', 'approved', now(), reviewed);
  insert into public.lineage_claims (subject_family_id, relation, object_family_id, source_card_id, quote, page, status, reviewed_at, reason)
    values (parastaevy, 'branched_from', dzagoevy, card, q_parastaevy, '365', 'approved', now(), reviewed);

  update public.ancestors set created_from_claim_id = c_suan where id = a_suan;
  update public.ancestors set created_from_claim_id = c_daur_sib where id = a_daur;
  update public.ancestors set created_from_claim_id = c_misik_sib where id = a_misik;
  update public.ancestors set created_from_claim_id = c_tsallag_sib where id = a_tsallag;
  update public.families set is_stub = true, stub_source_claim_id = c_daurovy where id = daurovy;
end $$;
