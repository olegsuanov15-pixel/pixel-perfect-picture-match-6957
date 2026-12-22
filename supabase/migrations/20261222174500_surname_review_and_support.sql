-- Фамилия, которой нет в каталоге: пояснение хранится отдельно, сама фамилия в families не создаётся.
-- Поддержка: человек пишет, чего хочет и почему. Бан стирает его следы на сайте, аккаунт остаётся для обжалования.

create table public.surname_reviews (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  surname text not null check (char_length(btrim(surname)) between 1 and 100),
  relation text not null check (relation in ('self', 'parent', 'roots')),
  relative_surname text not null default '' check (char_length(relative_surname) <= 100),
  explanation text not null check (char_length(btrim(explanation)) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create index support_messages_user_idx on public.support_messages (user_id, created_at desc);
create index support_messages_open_idx on public.support_messages (created_at desc) where status = 'open';

alter table public.surname_reviews enable row level security;
alter table public.support_messages enable row level security;

revoke all on public.surname_reviews, public.support_messages from anon, authenticated;
grant select on public.surname_reviews, public.support_messages to authenticated;
grant all on public.surname_reviews, public.support_messages to service_role;

create policy surname_reviews_own on public.surname_reviews
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy support_messages_own on public.support_messages
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
