-- Поддержка: ответ пользователю и переписка по обращению (решение владельца 31.12.2026).
-- Статусы обращения: open «новое», answered «отвечено», closed «закрыто».
-- Отвечать могут admin и moderator (решение владельца 31.12.2026: исключение для поддержки,
-- остальная модерация только у admin). Читать переписку может автор обращения и они же.
-- Все записи идут через серверные функции; политика вставки для сотрудников страхует прямой вызов.
-- Данные не меняются: старые сообщения остаются со статусом open или closed.

alter table public.support_messages drop constraint if exists support_messages_status_check;
alter table public.support_messages
  add constraint support_messages_status_check check (status in ('open', 'answered', 'closed'));

create or replace function public.is_support_staff(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(_user_id, 'admin') or public.has_role(_user_id, 'moderator')
$$;
revoke all on function public.is_support_staff(uuid) from public, anon;
grant execute on function public.is_support_staff(uuid) to authenticated, service_role;

create table public.support_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.support_messages(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  from_staff boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  -- Письмо пользователю об ответе сотрудника: none (ответ пользователя), sent, failed, no_key.
  email_status text not null default 'none' check (email_status in ('none', 'sent', 'failed', 'no_key')),
  email_id text,
  -- Когда автор обращения увидел ответ сотрудника (раздел «Мои обращения»).
  read_at timestamptz
);

create index support_replies_message_idx on public.support_replies (message_id, created_at);
create index support_replies_author_idx on public.support_replies (author_id, created_at desc);

alter table public.support_replies enable row level security;
revoke all on public.support_replies from anon, authenticated;
grant select, insert on public.support_replies to authenticated;
grant all on public.support_replies to service_role;

create policy support_replies_read on public.support_replies
  for select to authenticated
  using (
    public.is_support_staff(auth.uid())
    or exists (
      select 1 from public.support_messages m
      where m.id = support_replies.message_id and m.user_id = auth.uid()
    )
  );

create policy support_replies_staff_insert on public.support_replies
  for insert to authenticated
  with check (from_staff and author_id = auth.uid() and public.is_support_staff(auth.uid()));

drop policy if exists support_messages_own on public.support_messages;
create policy support_messages_own on public.support_messages
  for select to authenticated
  using (user_id = auth.uid() or public.is_support_staff(auth.uid()));
