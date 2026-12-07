-- Автоматический админ при подтверждённой почте: владелец olegsuanov15@gmail.com вместо investgio7@gmail.com
-- (аккаунт investgio7 больше не используется). Роль admin у olegsuanov15 уже есть в user_roles.
create or replace function public.is_auto_admin_email(_email text, _confirmed boolean)
returns boolean
language sql
immutable
set search_path to 'public'
as $$ select coalesce(_confirmed, false) and lower(coalesce(_email, '')) = 'olegsuanov15@gmail.com' $$;
