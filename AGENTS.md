## Hosting and database

> [!IMPORTANT]
> Lovable is no longer used. The live site https://ossetia.live is deployed on
> Vercel (project `ossetia/ironkarta`) from the `rabota-2212` branch (since 26.12.2026; `vercel-migration` is kept but no longer written to) and
> uses the owner's own Supabase project `husdrllnbhvspxaaaorx` (eu-central-1).
> Do not rewrite pushed git history (no force push, no amending or squashing
> pushed commits).

- **Schema changes.** Change the database only through a migration file in
  `supabase/migrations/` (`YYYYMMDDHHMMSS_name.sql`), applied after the owner
  explicitly answers «да». Before any change, back up the affected tables to a
  file outside the repo and show the SQL.
- **Data edits.** Show the change and wait for the owner's «да» before writing
  to production data.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated; regenerate it from the database instead.
- **Secrets.** Never commit secret values. `.env` holds only the public
  Supabase URL and publishable key. The `service_role` key is never saved in the
  repo or in files; server secrets live in Vercel environment variables.
- **Leftovers from Lovable.** Some code still references Lovable
  (`previewAuthStorage.ts`, `lovable-error-reporting.ts`, the
  `LOVABLE_API_KEY` branch in `map-points.server.ts`); it is inactive on Vercel
  and can be removed separately.
<!-- AGENT-MEMORY:BEGIN -->
- Resolve surname identity atomically through the database resolver and owner-profile trigger; keep browser comparison in sync with database keys, and merge all family references transactionally to prevent duplicate lineages and lost history.
- Submit guest and authenticated map_points through validated server functions with pending status, explicit consents, a honeypot and an atomic database frequency gate; derive signed-in identity from the verified bearer.
- Only admin roles in user_roles may moderate; validate has_role server-side before privileged reads or writes, never trust client role values. Exception (owner decision 31.12.2026): support inbox replies and closing support threads are allowed to admin and moderator (public.is_support_staff); everything else in moderation stays admin-only.
- Keep profiles and avatar storage owner-private; signed-in pages live under the client-only authenticated layout because browser sessions are unavailable during SSR.
- Share the header, mountain artwork and footer in the root shell; use separate content routes with individual metadata for discoverable navigation.
- Render maps with MapLibre on free OpenFreeMap tiles (no keys or map credentials in the browser) and coordinate-positioned approved markers at city or country centres.
- Public readers use the narrow public_map_points function, which exposes only approved city-level marks with consent and excludes hidden profiles; profile details and guest deletion capabilities remain private.
- Geocode structured city/country components only through an authenticated admin action and cache centers; never accept participant coordinates or precise addresses.
- Resolve moderation coordinates from city cache/geocoding, then bundled country centers, with validated admin-only manual city/country centers as a last resort; never cache a country fallback under a city key.
- Keep profile drafts in the edit form and await participant-query refresh before switching to the read-only view, so saved details and avatar stay current; mount toast notifications once in the root shell.
- Complete managed OAuth only after session hydration, carrying a sanitized same-origin return path in sessionStorage; route empty profiles to editing with a Google-name draft rather than persisting unconfirmed profile details.
- Grant automatic roles through verified-email auth lifecycle triggers and check admin via server-side has_role RPC, so client metadata cannot grant privileges.
- Keep messaging writes in authenticated database RPCs with locked conversation transitions and private RLS; this prevents bypassing pending, blocks, bans and decline cooldowns through client calls.
- Share one signed-in Realtime subscription in the account menu and invalidate messaging queries; this keeps unread badges and active chats synchronized without duplicate channels.
- Expose participant contact fields only through authenticated narrow RPCs and sign peer avatars after inbox authorization; email and private profiles must never reach public pages.
- Enforce rolling messaging frequency limits in write triggers using one per-account transaction lock and private event rows; requests, retries and first messages must share atomic rollback-safe enforcement across all dialogs.
- Share the surname view between the canonical Cyrillic surname URL and legacy family URLs; public cards use published-only RLS, editorial writes require server-verified admin, and guest stories use validated server writes with a private atomic frequency gate.
- Keep app navigation and notification badges in the shared shell; catalogue and story cards consume public query DTOs, while participant totals expose only an aggregate count and no account identifiers.
- Scope the map-home overlay and compact controls through the map-app shell selector, so other page headers retain their presentation.
<!-- AGENT-MEMORY:END -->
