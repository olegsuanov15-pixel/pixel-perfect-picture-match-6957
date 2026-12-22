-- Кто отправил отметку с сайта. Пусто, если отметку внесли вручную.
-- Нужно, чтобы после регистрации чужая отметка не привязывалась сама:
-- ручную можно сохранить за человеком сразу, отметку другого человека — только после ответа.
-- Существующие строки не меняются: submitted_by остаётся пустым.
-- Применяется только после «да» владельца.

alter table public.map_points
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null;

comment on column public.map_points.submitted_by is
  'Аккаунт, который отправил отметку с сайта. Пусто, если отметку внесли вручную.';

create index if not exists map_points_submitted_by_idx
  on public.map_points (submitted_by)
  where submitted_by is not null;
