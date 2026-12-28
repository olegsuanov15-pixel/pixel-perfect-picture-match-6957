import { homePlaces } from "@/data/village-places";
export type VillageFamily = { id: string; name: string; slug: string };
export type VillageSource = {
  family_id: string;
  home_villages: string[] | null;
  region: string | null;
  /** Источники родовых сёл (family_details.home_village_sources): note — пометка к селу у этой фамилии. */
  home_village_sources?: unknown;
};
export type VillageRecord = {
  slug: string;
  /** Название села, как на карте («Тли»). */
  name: string;
  /** Заголовок страницы: название, у тёзок с ущельем в скобках («Тли (Мамисонское ущелье)»). */
  title: string;
  region: string;
  families: VillageFamily[];
  /** Записи фамилий, из которых собрана страница («Тли (Мамисонское ущелье) — где жили Суановы»). */
  raws: string[];
  /** Старые адреса страницы (301). */
  legacy: string[];
};

export function placeKey(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ");
}

export function slugPart(value: string) {
  return placeKey(value)
    .replace(/[^0-9a-zа-я-]+/gi, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Страницы сёл (решение владельца 9.12.2026): адрес и заголовок только по названию села, без пояснений
 * из записи фамилии («Тли (Мамисонское ущелье) — где жили Суановы» → «Тли»; «Луар (Алагирское ущелье) → Тли»
 * → два села). Тёзки различаются ущельем в скобках: «Тли (Мамисонское ущелье)». Одно село = одна точка:
 * записи разных фамилий с одной точкой на карте — одна страница. Старые адреса (до 9.12) в `legacy`,
 * маршрут отдаёт с них 301.
 */
export function collectVillages(families: VillageFamily[], details: VillageSource[]): VillageRecord[] {
  const byId = new Map(families.map((family) => [family.id, family]));
  const groups = new Map<string, VillageRecord & { raw: Set<string>; ownRegion: boolean }>();
  const rawTo = new Map<string, string>(); // «запись|регион» → ключ первой страницы
  for (const row of details) {
    const family = byId.get(row.family_id);
    if (!family) continue;
    const familyRegion = row.region?.trim() ?? "";
    for (const raw of row.home_villages ?? []) {
      if (!raw.trim()) continue;
      // Ущелье из самой записи («(Мамисонское ущелье)») точнее региона фамилии, который бывает общим на все её сёла.
      const own = gorgeOf(raw);
      const gorge = own || shortGorge(familyRegion);
      for (const place of homePlaces(raw, familyRegion)) {
        const name = place.name.trim();
        // Название села с заглавной буквы: «одноимённое село на Суатиси» — пояснение, не село.
        if (!name || !/^[А-ЯЁA-Z]/.test(name)) continue;
        // Без точки на карте одно название — одна страница, если ущелье не названо в самой записи.
        const key = place.center
          ? `${placeKey(name)}@${place.center.latitude.toFixed(2)},${place.center.longitude.toFixed(2)}`
          : `${placeKey(name)}|${placeKey(own)}`;
        const rawKey = `${placeKey(raw)}|${placeKey(familyRegion)}`;
        if (!rawTo.has(rawKey)) rawTo.set(rawKey, key);
        const existing = groups.get(key);
        if (existing) {
          if (!existing.families.some((item) => item.id === family.id)) existing.families.push(family);
          if ((!existing.region || (own && !existing.ownRegion)) && gorge) {
            existing.region = gorge;
            existing.ownRegion = Boolean(own);
          }
          existing.raw.add(raw.trim());
        } else {
          groups.set(key, { slug: "", name, title: name, region: gorge, ownRegion: Boolean(own), families: [family], raws: [], legacy: [], raw: new Set([raw.trim()]) });
        }
      }
    }
  }
  const villages = [...groups.values()].sort(
    (a, b) => a.name.localeCompare(b.name, "ru") || a.region.localeCompare(b.region, "ru"),
  );
  const namesakes = new Map<string, number>();
  for (const village of villages) namesakes.set(placeKey(village.name), (namesakes.get(placeKey(village.name)) ?? 0) + 1);
  const used = new Set<string>();
  for (const village of villages) {
    const twin = (namesakes.get(placeKey(village.name)) ?? 0) > 1;
    const short = shortGorge(village.region);
    village.title = twin && short ? `${village.name} (${short})` : village.name;
    let slug = slugPart(village.name) || "selenie";
    if (twin && short) slug = `${slug}-${slugPart(short)}`;
    for (let copy = 2; used.has(slug); copy += 1) slug = `${slugPart(village.title) || "selenie"}-${copy}`;
    used.add(slug);
    village.slug = slug;
    village.raws = [...village.raw];
  }
  // Старые адреса: прежний алгоритм (слаг из всей записи фамилии) → первая страница этой записи.
  const byKey = new Map([...groups.entries()].map(([key, village]) => [key, village]));
  for (const old of legacySlugs(families, details)) {
    const target = byKey.get(rawTo.get(old.rawKey) ?? "");
    if (target && target.slug !== old.slug && !used.has(old.slug)) target.legacy.push(old.slug);
  }
  return villages.map(({ raw: _raw, ownRegion: _own, ...village }) => village);
}

/** «(Мамисонское ущелье)» в записи фамилии. */
function gorgeOf(raw: string) {
  return (
    [...raw.matchAll(/\(([^)]*)\)/g)]
      .map((match) => (match[1] ?? "").replace(/\s*\(.*$/, "").replace(/^ранее\s+/i, "").trim())
      .find((note) => /ущель|обществ/i.test(note)) ?? ""
  );
}
/** «Мамисонское ущелье · Ксурт» → «Мамисонское ущелье»: для скобок у тёзок. */
function shortGorge(region: string) {
  const parts = region
    .replace(/\s*\([^)]*\)?/g, "")
    .split(/\s*[·,;]\s*/)
    .map((part) => part.replace(/^ранее\s+/i, "").trim())
    .filter(Boolean);
  return parts.find((part) => /ущель|обществ|район/i.test(part)) ?? parts[0] ?? "";
}

/** Адреса сёл до 9.12.2026: слаг из всей записи, при совпадении — с регионом фамилии. */
function legacySlugs(families: VillageFamily[], details: VillageSource[]) {
  const ids = new Set(families.map((family) => family.id));
  const seen = new Map<string, { name: string; region: string; rawKey: string }>();
  for (const row of details) {
    if (!ids.has(row.family_id)) continue;
    const region = row.region?.trim() ?? "";
    for (const raw of row.home_villages ?? []) {
      const name = raw.trim();
      if (!name) continue;
      const key = `${placeKey(name)}|${placeKey(region)}`;
      if (!seen.has(key)) seen.set(key, { name, region, rawKey: key });
    }
  }
  const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "ru") || a.region.localeCompare(b.region, "ru"));
  const used = new Set<string>();
  return list.map((item) => {
    let slug = slugPart(item.name) || "selenie";
    if (used.has(slug)) slug = `${slug}-${slugPart(item.region) || "mesto"}`;
    for (let copy = 2; used.has(slug); copy += 1) slug = `${slugPart(item.name) || "selenie"}-${copy}`;
    used.add(slug);
    return { slug, rawKey: item.rawKey };
  });
}

export function findVillage(villages: VillageRecord[], slug: string) {
  return villages.find((village) => village.slug === slug) ?? null;
}

/** Страница, на которую ведёт старый адрес села (301). */
export function movedVillage(villages: VillageRecord[], slug: string) {
  const exact = villages.find((village) => village.legacy.includes(slug));
  if (exact) return exact;
  // Адрес тёзки с ущельем («цагат-ламардон-даргавское-ущелье»), а тёзки слились в одну страницу: ведём на неё,
  // если такая страница одна.
  const base = villages.filter((village) => slug.startsWith(`${village.slug}-`) && /-(ущелье|общество|район)$/.test(slug));
  return base.length === 1 ? base[0]! : null;
}

/**
 * Подпись записи родового села без пояснения после тире (правила, п. 7: в интерфейсе без «—»):
 * «Тли (Мамисонское ущелье) — где жили Суановы» → «Тли (Мамисонское ущелье)».
 */
export function homeLabel(raw: string) {
  return raw.split(/\s[—–]\s/)[0]!.trim();
}

export function villageByName<T extends Pick<VillageRecord, "name" | "region" | "slug" | "raws">>(villages: T[], name: string, region = "") {
  // Запись фамилии целиком («Тли (Мамисонское ущелье) — где жили Суановы»): страница, собранная из неё.
  const raw = name.trim();
  const fromRaw = villages.find((village) => village.raws.includes(raw));
  if (fromRaw && placeKey(fromRaw.name) !== placeKey(raw)) return fromRaw;
  const key = placeKey(name);
  const regionKey = placeKey(region);
  return (
    villages.find((village) => placeKey(village.name) === key && (!regionKey || placeKey(village.region) === regionKey)) ??
    villages.find((village) => placeKey(village.name) === key) ??
    null
  );
}
