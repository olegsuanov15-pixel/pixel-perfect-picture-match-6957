-- family_pages падала при каждом вызове: оператор pg_trgm %> лежит в схеме extensions,
-- а у функции search_path = public. Тело не меняется, только путь поиска.
-- Откат: ALTER FUNCTION public.family_pages(uuid, boolean, real) SET search_path = public;
ALTER FUNCTION public.family_pages(uuid, boolean, real) SET search_path = public, extensions;
