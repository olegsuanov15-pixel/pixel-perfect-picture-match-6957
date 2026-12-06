-- Пометка источника варианта написания (например «АС-ИР 2023, №475 (осет.)»). Пусто — добавлено вручную или слиянием.
alter table public.family_aliases add column if not exists source text;
