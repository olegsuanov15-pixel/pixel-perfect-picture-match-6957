# Переезд «Иронкарты» с Lovable на Supabase + Vercel

Ветка `vercel-migration` сделана поверх `developer-update`. Сайт в ней собирается без Lovable.

## Что изменено в коде

| Было (Lovable) | Стало |
| --- | --- |
| Сборка через `@lovable.dev/vite-tanstack-config` | Обычный `vite.config.ts`: те же плагины (TanStack Start, React, Tailwind, tsconfig paths) и Nitro. На Vercel пресет `vercel` включается сам, локально собирается Node-сервер. Пресет можно задать переменной `NITRO_PRESET` |
| Вход через Google через `@lovable.dev/cloud-auth-js` | Штатный `supabase.auth.signInWithOAuth({ provider: 'google' })` с возвратом на `/auth` (`src/hooks/use-social-login.ts`) |
| Геокодинг городов через шлюз `connector-gateway.lovable.dev` | Прямой запрос к Google Geocoding API с серверным ключом `GOOGLE_MAPS_API_KEY`. Если задан `LOVABLE_API_KEY`, по-прежнему используется шлюз Lovable (`src/lib/map-points.server.ts`) |
| Политика конфиденциальности упоминала Lovable Cloud и аналитику Lovable | Хранение — Supabase, раздел про аналитику Lovable убран: на своём хостинге её нет |

Проверено: `tsc` без ошибок, 52 теста проходят, сборка с `NITRO_PRESET=vercel` даёт `.vercel/output`.

**Не вливать в `main`, пока проект подключён к Lovable.** После слияния вход через Google на сайте Lovable перестанет работать: в Lovable Cloud вход через Google идёт через их сервис, а не напрямую через Supabase.

## Порядок переезда

1. **Выгрузить данные из Lovable.** База: More → Database → Manage → Settings → Export project data. Получится файл `.backup` (PostgreSQL custom format), в нём структура, данные, функции, триггеры и аккаунты пользователей. Файлы хранилища (аватары) скачиваются отдельно: More → Storage.
2. **Создать проект Supabase** (регион Frankfurt). Восстановить базу:
   `pg_restore --no-owner -d "<строка подключения Supabase>" export.backup`
   Флаг `--no-privileges` не ставить: права ролей `anon` и `authenticated` на таблицы должны восстановиться вместе со схемой, иначе сайт не увидит данные.
   Нужен PostgreSQL 16 или новее. Сначала проверить на пустом проекте. Затем создать бакеты хранилища с теми же именами и загрузить файлы.
3. **Проверить, что после восстановления на месте:** функции `resolve_family_id`, `sync_family_relations`, `trg_sync_family_relations` и триггер `family_relations_sync` на `family_details`. Их добавляли прямым SQL, в миграциях Drizzle их нет, но экспорт базы их содержит. Также проверить RLS-политики и функцию `has_role`.
4. **Supabase → Authentication:**
   - Providers → Google: включить и вписать Client ID и Secret из Google Cloud Console.
   - В Google Cloud добавить redirect URI `https://<project>.supabase.co/auth/v1/callback`.
   - URL Configuration: Site URL `https://ossetia.live`. Redirect URLs: `https://ossetia.live/auth`, `https://www.ossetia.live/auth`, а для проверки ещё адрес вида `https://*.vercel.app/auth`.
   - Почта (подтверждение, сброс пароля): подключить SMTP или оставить встроенную отправку Supabase. У встроенной жёсткие лимиты.
5. **Vercel:** Add New → Project → импорт репозитория, ветка `vercel-migration`. Framework Preset: Other. Build Command: `bun run build` (или `npm run build`). Переменные окружения:

   | Переменная | Откуда |
   | --- | --- |
   | `VITE_SUPABASE_URL`, `SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | Там же, publishable (anon) key |
   | `VITE_SUPABASE_PROJECT_ID` | ID проекта Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | Там же, service role / secret key. Только на сервере, никогда не с префиксом `VITE_` |
   | `GOOGLE_MAPS_API_KEY` | Google Cloud → ключ с включённым Geocoding API (серверный) |
   | `LOVABLE_CRON_SECRET` | Любая длинная случайная строка. Служит солью для обезличивания IP в защите от спама. Имя оставлено старое, чтобы не трогать код |

   Переменные из Vercel имеют приоритет над файлом `.env` в репозитории. После переезда `.env` лучше удалить из репозитория и добавить в `.gitignore`.
6. **Домен ossetia.live:** Vercel → Project → Settings → Domains → добавить `ossetia.live` и `www.ossetia.live`, затем внести в Namecheap (Advanced DNS) записи, которые покажет Vercel.
7. **Проверить на новом адресе:** каталог и страницы фамилий, карту, вход по email и через Google, отправку отметки и её одобрение в `/admin` (геокодинг), личные сообщения.
8. **Только после этого** влить `vercel-migration` в `main` и отключить Lovable.
