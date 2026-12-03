-- Закрытое хранилище оригиналов книг из библиотеки источников.
-- Не публичное; читать может только админ. Загружает скрипт sources-library/import.mjs ключом service_role.
insert into storage.buckets (id, name, public, file_size_limit)
values ('source-files', 'source-files', false, 52428800)
on conflict (id) do nothing;

create policy "admins read source files" on storage.objects
  for select to authenticated
  using (bucket_id = 'source-files' and public.has_role(auth.uid(), 'admin'::public.app_role));
