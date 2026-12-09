-- Загрузка book_facts скриптом с компьютера владельца (service_role, ключ только в переменной окружения).
grant select, insert, update, delete on public.book_facts to service_role;
