-- Таблицы сёл (20261208130000_villages.sql) создавались без прав для service_role,
-- поэтому скрипт заполнения (scripts/razbor/zapis_sel.py) с серверным ключом получал 403.
-- Гостям доступ по-прежнему закрыт; читать через RLS может только админ.
grant select, insert, update, delete on public.villages, public.village_aliases, public.family_villages to service_role;
