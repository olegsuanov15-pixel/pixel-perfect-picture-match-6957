# Родословная: «Моя линия» и «Возможное родство» — предложение

Статус: **только предложение.** Миграций нет, база не менялась. Всё ниже — эскиз для обсуждения;
применять только через `supabase/migrations/` после резервной копии и «да» владельца.

Что уже сделано на ветке `rodoslovnaya`:

- вкладка «Родословная» по макету `docs/design/rodoslovnaya-vkladka-maket.html`;
- круговая схема и вид «Сверху вниз» строятся из одобренных `lineage_claims`, `ancestors`, `families` и `family_details`;
- карточки «Моя линия» и «Возможное родство» сверстаны, но работают на тестовых данных
  (`src/lib/rodoslovnaya-demo.ts`). Они видны только локально и в превью Vercel
  (`VITE_LINEAGE_DEMO=1` при `VERCEL_ENV=preview`). Из рабочей сборки они вырезаны целиком: это проверено поиском строк в бандле.

## 1. Что хранится

### 1.1 Личная мужская линия

Одна линия на пользователя: цепочка предков от пользователя вверх по отцу.

```sql
-- Личная линия: только владелец видит и пишет.
create table public.user_lineage_people (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users(id) on delete cascade,
  generation    smallint not null check (generation between 0 and 40), -- 0 = сам пользователь, 1 = отец, ...
  given_name    text not null check (char_length(given_name) between 1 and 60),
  patronymic    text check (char_length(patronymic) <= 60),
  birth_year    smallint check (birth_year between 1500 and 2100),
  death_year    smallint check (death_year between 1500 and 2100),
  is_living     boolean not null default false,  -- живые никогда не показываются другим
  place         text check (char_length(place) <= 120),            -- город/село, без адреса
  note          text check (char_length(note) <= 300),             -- «87-й гв. авиаполк, 36 вылетов»
  evidence_kind text check (evidence_kind in ('archive','family_memory','document')),
  evidence_url  text check (evidence_url ~ '^https://'),           -- ссылка на архив (Память народа и т. п.)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, generation),
  check (death_year is null or birth_year is null or death_year >= birth_year)
);

-- Привязка самого раннего известного предка к узлу рода: «версия пользователя», идёт на модерацию.
create table public.user_lineage_links (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null unique references auth.users(id) on delete cascade, -- одна линия
  earliest_person_id  uuid not null references public.user_lineage_people(id) on delete cascade,
  family_id           uuid not null references public.families(id),
  ancestor_id         uuid references public.ancestors(id),         -- узел рода (Суан), если известен
  unknown_generations smallint check (unknown_generations between 0 and 40), -- null = «[N]»
  home_village        text check (char_length(home_village) <= 120),
  status              text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by         uuid references auth.users(id),
  reviewed_at         timestamptz,
  review_note         text,
  created_at          timestamptz not null default now()
);
```

### 1.2 Возможное родство

```sql
-- Совпадения вычисляются на сервере, публикуются только после модерации.
create table public.kinship_matches (
  id           uuid primary key default gen_random_uuid(),
  user_a       uuid not null references auth.users(id) on delete cascade,
  user_b       uuid not null references auth.users(id) on delete cascade,
  reason       text not null check (reason in ('surname_village','common_ancestor')),
  family_id    uuid not null references public.families(id),
  ancestor_id  uuid references public.ancestors(id),
  status       text not null default 'pending'
               check (status in ('pending','approved','rejected')),        -- модерация админом
  a_state      text not null default 'new' check (a_state in ('new','seen','hidden','wants_contact')),
  b_state      text not null default 'new' check (b_state in ('new','seen','hidden','wants_contact')),
  notified_a_at timestamptz,
  notified_b_at timestamptz,
  created_at   timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b, family_id)
);

-- 18+: подтверждение возраста при включении функции (даты рождения в profiles нет).
alter table public.profiles add column kinship_opt_in_at timestamptz;   -- согласие на поиск родства
alter table public.profiles add column adult_confirmed_at timestamptz;  -- «мне есть 18»
```

Правила совпадения (функция `security definer`, вызывается по cron или после одобрения привязки):

- **фамилия + родовое село:** одобренные `user_lineage_links` с одним `family_id` и одним
  `home_village` (после нормализации `placeKey`);
- **общий предок:** у обоих одобренная привязка к одному `ancestor_id` или к фамилиям, связанным
  одобренными `lineage_claims` (братья одного корня, ветви).

Кто попадает в совпадения: только пользователи, у которых есть `kinship_opt_in_at` и `adult_confirmed_at`, профиль не скрыт, нет взаимной блокировки и нет бана.

## 2. RLS

```sql
alter table public.user_lineage_people enable row level security;
alter table public.user_lineage_links  enable row level security;
alter table public.kinship_matches     enable row level security;

-- Личная линия: только владелец. Админ читает через security definer RPC с has_role.
create policy ulp_owner_all on public.user_lineage_people
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Привязка: владелец читает и создаёт; статус меняет только админ через RPC.
create policy ull_owner_select on public.user_lineage_links
  for select to authenticated using (owner_id = auth.uid());
create policy ull_owner_insert on public.user_lineage_links
  for insert to authenticated with check (owner_id = auth.uid() and status = 'pending');
-- update/delete — только RPC (submit_lineage_link / withdraw_lineage_link), без прямых политик.

-- Совпадения: участник видит только одобренные и только свои; прямых записей нет.
create policy km_participant_select on public.kinship_matches
  for select to authenticated
  using (status = 'approved' and auth.uid() in (user_a, user_b));

revoke all on public.user_lineage_people, public.user_lineage_links, public.kinship_matches from anon;
```

Что показывается другому участнику (через узкую RPC `kinship_match_card(match_id)`, после проверки, что он участник):

- фамилия;
- город;
- узел рода («по линии Суана»);
- для каждого предка — имя и годы, **только если `is_living = false`**.

Что не показывается никогда: email, отчество живых, сам пользователь, точное место.

Контакт: кнопка «Посмотреть» → `wants_contact`. Диалог открывается, только когда у обоих стоит `wants_contact`. Дальше работают существующие правила мессенджера: pending, блокировки, баны, частота.

Уведомления:

- не больше одного в сутки, только колокольчиком (почты нет);
- `notify_kinship()` проверяет `notified_*_at < now() - interval '1 day'` под той же транзакционной блокировкой на аккаунт, что и частота сообщений;
- счётчик колокольчика добавляет число новых одобренных совпадений (`a_state/b_state = 'new'`).

«Скрыть» → `hidden`: карточка больше не показывается, повторного уведомления по этой паре нет.

Плашка «Версия · не окончательный факт» стоит на каждой карточке родства и на одобренной привязке пользователя.

## 3. Экраны

1. **Вкладка «Родословная»** (сделано):
   - схема рода;
   - справа «Моя линия», если она есть у вошедшего пользователя и привязана к этому роду; если линии нет — кнопка «Добавить свою линию».
2. **«Моя линия» — редактор** (в кабинете, `_authenticated/my-line`):
   - список поколений сверху вниз: имя, отчество, годы, место, «жив», заметка, ссылка на архив, тип подтверждения;
   - «Добавить предка» — следующее поколение вверх;
   - внизу — «Привязать к роду»: выбор фамилии, узла (предка) и числа неизвестных поколений (или «не знаю»).
3. **Отправка на модерацию:** статус привязки на карточке («на проверке», «одобрено», «отклонено» с причиной).
4. **Админка → «Линии пользователей»:** очередь привязок; цепочка без живых; источники; одобрить или отклонить.
5. **Админка → «Совпадения»:** очередь `kinship_matches`, причина совпадения, одобрить или отклонить.
6. **Карточка «Возможное родство»** (сделано по макету): «Посмотреть» → страница совпадения с плашкой «Версия» и кнопкой «Хочу связаться»; «Скрыть».
7. **Настройки профиля:** «Искать возможных родственников» (согласие и подтверждение 18+) и «Удалить мою линию».

## 4. Карточка «Возможное родство»: четыре состояния

Стиль и размеры как в макете, меняются только текст и кнопка.

1. **Не вошёл:**
   - заголовок «Найди родню по линии {родоначальник}»;
   - текст «Запиши свою линию, хотя бы отца и деда…»;
   - кнопка «Записать свою линию» ведёт на `/auth` с возвратом на эту страницу.
2. **Вошёл, линии нет:**
   - текст «Добавь хотя бы деда и прадеда…»;
   - кнопка «Добавить предка».
3. **Линия есть, совпадений нет:**
   - текст «Пока совпадений нет…»;
   - строка «Линий {фамилия} на сайте: N».
4. **Совпадение:** как в макете.

Пока таблиц для линий нет, на живом сайте у всех состояние 1. Состояния 2–4 видны только в превью, на тестовых данных; переключаются плашкой «Превью, тестовые данные». Их тексты и тестовые данные вырезаны из рабочей сборки, это проверено поиском строк.

{родоначальник}:
- предок главной ветви из одобренных связей, в родительном падеже («Суана»);
- иначе `family_details.progenitor`, если там одно имя без пояснений;
- иначе фамилия в родительном падеже («по линии Каллаговых»).

Вопрос: подходит ли такая замена для фамилий без родоначальника?

## 5. Вопросы к владельцу

Ничего из этого не придумано: где данных нет, оставлено как в макете или вынесено сюда.

1. **Подписи мест в макете и в базе не совпадают.**

   | Фамилия | В макете | В `family_details` |
   |---|---|---|
   | Дауровы | Даргавское ущелье / Даргавс | Цагат Хинцаг |
   | Цаллаговы | Нижний Унал | Унал |
   | Мисиковы | равнина | Ксурт |
   | Дзагоевы | Кемульта | Махческ |

   Сейчас показаны данные из базы. Если правы подписи макета, нужно исправить `family_details`. Это правка данных, нужно «да».
2. **«Загой»** в макете — промежуточный предок между Суановыми и Дзагоевыми. В `ancestors` его нет, поэтому на схеме Дзагоевы идут сразу от Суановых. Добавить его черновиком в `ancestors` / `lineage_claims` по источнику?
3. **«Все версии и источники (3)».** У нас считается число разных источников одобренных связей: для Суановых их 2 (Гутнов, «Потерянная Осетия: Тли»). Что должно означать число в скобках?
4. **Куда ведёт «Все версии и источники»?** Сейчас ссылка раскрывает список цитат под плашкой. Нужно ли вместо этого вести на вкладку «Источники»?
5. **Легенда без личной линии.** На живом сайте первый пункт — просто «Суановы», без «и ваша линия». Так правильно?
6. **Текущая фамилия.** На странице Дзагоевых главная ветвь тоже «Суан», а Дзагоевы — одна из ветвей. Нужно ли выделять текущую фамилию отдельно (обводкой)? В макете этого случая нет.
7. **Несколько версий происхождения** (Габуевы: от Алборовых и от Кубатиевых). Сейчас над схемой переключатель «Версия 1 / Версия 2» в стиле переключателя «Круг рода». В макете его нет — подходит ли такой вариант?
8. **Фамилии, связанные без уточнения** (`related_unspecified`). В макете их нет. Сейчас под схемой отдельный блок «Родственные фамилии» в стиле карточек «Фамилии одного корня».
9. **Пустое состояние.** Если связей нет, показывается заголовок и «Пока нет данных — дополните историю». Нужен ли свой макет?
10. **Корень — фамилия, а не село** (Каллаговы → Боциевы, Кочиевы…). В центре кружка тогда название фамилии, шрифт уменьшен, чтобы влезло в r=26. Легенда в этом случае — «Фамилии от Каллаговых». Подходит?
11. **Подпись главной фамилии в карточках «Фамилии одного корня».** Текущая фамилия в список не входит, как в макете. Если открыта страница Дзагоевых, в списке есть Суановы — нужна ли им особая подпись?
12. **«Моя линия» для 18+ и живых.** Живых родителей (Валерий Харитонович) другим не показываем, но владельцу показываем полностью. Верно?
13. **Подтверждение возраста.** Хватит отметки «мне есть 18» или нужна дата рождения?
