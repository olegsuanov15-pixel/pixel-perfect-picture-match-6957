# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two equally important groups, often the same people:

- **Ossetian diaspora finding their own.** People of Ossetian descent living in different countries and cities. They mark their surname and city on the map, look for people with the same surname or relatives nearby, and message them.
- **People researching their family's history.** Readers who want the history of a surname: ancestral villages, founders, published legends and documents with sources. Some contribute their own stories or corrections.

Admins (the owner and editors) review map marks, surname data, participant stories and reports.

## Product Purpose

Иронкарта is a digital map of Ossetian surnames. It does two things. It works as a living census of where Ossetian families live today, and as a sourced reference for each surname's roots. Success means people find their surname, see where their own people are, add themselves with consent, and reach each other. The surname histories they read should be trustworthy.

Tagline in use: «Из Осетии. С любовью.» / «Разные города. Одни корни.»

## Positioning

It joins two things in one place: a consent-based, moderated map of where Ossetian families live now (surname + city only), and an editorially reviewed, source-cited history of each surname (ancestral villages, founders, materials). Participants can then contact each other privately inside the product.

## Operating Context

- Main flows: browse the map (filter by surnames, participants or history), search for a surname, open a surname page (overview, history, map, links), add a mark as a guest or signed-in participant, sign in with Google or email, edit a profile, use private messages and requests, submit a story.
- Admin flows: moderate marks (approve or reject, with city or country centre coordinates), reports, the surname editor and aliases, and the queue of participant stories.
- Built and maintained in Lovable (TanStack Start, React, Tailwind, shadcn/ui, Lovable Cloud/Supabase). Schema and secrets are managed in Lovable. See AGENTS.md.

## Capabilities and Constraints

- The map is rendered with MapLibre on free OpenFreeMap tiles (style `positron`), with no API keys or map credentials in the browser. Tiles are only the base map: mark privacy is unchanged. Public marks are placed at the city or country centre, never at an address or precise coordinates.
- Public marks show only surname, country and city, at the city or country centre. Precise addresses, participant coordinates, email and hidden profiles never reach public pages.
- Every submission (marks, stories) is saved as pending and published only after admin moderation, with explicit consent. Guests can delete their mark through a personal link.
- Surname aliases exist in the editor, but spelling variants (e.g. Гиоевы / Джиоевы) are NOT merged into one lineage, even when ancestral villages match, unless an approved source explicitly says they are the same family or the owner/moderator confirms it.
- Messaging has request/accept, blocks, reports, bans and server-side frequency limits.
- Email notifications for messages are deferred ("скоро").
- Interface language is Russian today. Other languages (Ossetian, English) are undecided.

## Evidence on Hand

- Published surname materials for Суановы. A stub exists for Кадзаевы.
- One photographic asset: `src/assets/caucasus-panorama.jpg` (Caucasus mountains with an Ossetian tower).
- No testimonials, participant counts, press or partner claims exist. Do not fabricate them, and do not use demo marks or invented family facts.

## Product Principles

1. **Sources before stories.** Surname history is published only from sources and after editorial review. Never invent facts, and never present a legend as documented fact.
2. **Privacy first.** Only surname and city are public, and only with consent and after moderation. When in doubt, show less.
3. **Mobile first.** The primary scene is a phone (390×844). Desktop (1280) must work well but comes second.
4. **Two jobs, one map.** Finding your people today and understanding your roots carry equal weight. Neither should bury the other.
5. **Honest emptiness.** When data is missing, say so plainly and invite a contribution (e.g. «Пока нет данных — дополните историю») instead of filling the gap.
6. **Approved sources only.** Surname and history content may come only from three kinds of sources:
   - **Books in the source library.** Only books an admin has added to the private library (`source_documents` / `source_pages` in Supabase, prepared in `sources-library/` locally). Adding a book to the library is what approves it. Today: Гутнов «Осетинские фамилии» (2012; the 2019 edition counts as the same source), Гутнов «Века и люди» vol. 1 (2001) and vol. 2 (2004), Марзоев (сост.) «Фамилии Осетии», vol. 4 (СОИГСИ, 2024). With a narrower scope: Цагаева «Топонимия Северной Осетии» (parts 1 and 2), only for names of villages and places and the surnames tied to them; Тменов «Средневековые памятники», only for monuments (towers, crypts, sanctuaries) and the surnames tied to them. Both are OCR scans: a quote from them goes on the site only after it is checked against the scan. «Посемейные списки населённых пунктов Владикавказского округа Терской области на 1886 год» (ЦГА РСО-А, vols. 1–6, 8, 9, 2011–2023) and Марзоев, Габолаев «Именной список туземцам мужского пола Осетинского округа… 1863 года» (2021), only for ancestral villages and the number of households or people per surname; names of individual people from these censuses are not shown on the site for now (a separate decision). Челехсаты «Осетия и осетины» (2nd ed., 2009), only for the block of notable members of a surname, and only historical and public figures. Блиев, Бзаров «История Осетии с древнейших времён до конца XIX в.» (2000), only for general historical background.
   - **Allowed websites:** Потерянная Осетия (lostosetia.ru), СОИГСИ (soigsi.com), РГБ (search.rsl.ru), ЦГА РСО-А (cgarso.ru, including the 1886 family lists), National Archives of Georgia (archive.gov.ge). Spellings only (not lineage, villages or any fact about a family): АС-ИР «Единый государственный реестр осетинских фамильных имён» (as-ir.ru/nauka/15264/), for matching Ossetian, old Russian, Georgian and Latin spellings of a surname; every match is reviewed before it becomes an alias, never merged automatically. A new site is allowed only when the owner adds it to this list.

   - **Family archives and family tradition (семейный архив / предание).** Memoirs, family trees and other papers that a family hands over (first: the Suanov family memoir «Мои предки» by С. С. Суанов and its family tree). This is the lowest level of trust: below every book and website, so in any disagreement the book or site version comes first and the tradition is shown as a further version. Every use is captioned «по семейному преданию …» (e.g. «по семейному преданию Суановых»), never presented as documented fact. Publication only after the owner's explicit «да», given after the family has consented. Living people are never named. The scans and transcriptions stay outside git (docs/semeynyy-arhiv/); until publication, drafts are kept as files, not in the database.

   Everything else is out: no Wikipedia, no other websites, no books outside the library. Always cite the exact edition and printed page. This also applies to any future AI search for new surnames: it only drafts from these sources, and an editor reviews before publishing.
7. **Never merge spelling variants by assumption.** Surname variants stay separate unless an approved source explicitly links them or the owner/moderator confirms it.
