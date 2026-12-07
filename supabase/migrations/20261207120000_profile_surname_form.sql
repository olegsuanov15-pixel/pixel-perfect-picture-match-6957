-- Форма фамилии участника в кабинете «Мой род»: «Суанов» (m) или «Суанова» (f). По умолчанию мужская.
-- Женская форма строится в приложении по правилу -ов → -ова, -ев → -ева, -ин → -ина (в реестре АС-ИР
-- женских русских форм нет). Колонка закрыта той же RLS, что и весь профиль (только владелец);
-- публичные функции её не отдают.
alter table public.profiles
  add column if not exists surname_form text not null default 'm'
  constraint profiles_surname_form_check check (surname_form in ('m', 'f'));

comment on column public.profiles.surname_form is
  'Форма фамилии в кабинете: m — мужская («Суанов»), f — женская («Суанова»). По умолчанию m.';
