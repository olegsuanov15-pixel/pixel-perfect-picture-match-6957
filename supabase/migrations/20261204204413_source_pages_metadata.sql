-- Структурированные сведения страницы источника: для сайтов вроде lostosetia.ru это координаты объекта,
-- ущелье, общество, категория, URL и «Связь с фамилиями» отдельным списком. У книг поле пустое ({}).
-- Доступ не меняется: source_pages читают только администраторы (политика «admins read source pages»).
alter table public.source_pages
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Поиск страниц по фамилии из списка «Связь с фамилиями»: metadata @> '{"families": ["Суановы"]}'.
create index if not exists source_pages_metadata_families_idx
  on public.source_pages using gin ((metadata -> 'families') jsonb_path_ops);
