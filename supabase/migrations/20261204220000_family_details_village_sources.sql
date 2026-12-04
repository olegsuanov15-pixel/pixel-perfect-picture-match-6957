-- Источник родовых селений, внесённых не из основной статьи фамилии: например, «Потерянная Осетия» (lostosetia.ru).
-- Элемент массива: {"village": строка из home_villages, "source": "Потерянная Осетия",
--   "credit": "по данным «Потерянной Осетии»", "url": "https://lostosetia.ru/object/<id>/", "kind": "селение" | "памятник"}.
-- Читается публично вместе с family_details (политика details_public): на плашке пути фамилии видна ссылка на источник.
alter table public.family_details
  add column if not exists home_village_sources jsonb not null default '[]'::jsonb;

alter table public.family_details
  add constraint family_details_home_village_sources_array check (jsonb_typeof(home_village_sources) = 'array');
