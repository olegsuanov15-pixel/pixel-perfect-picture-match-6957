import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronRight, ExternalLink, Globe2, Landmark, Library, MapPin, Plus, Search, SlidersHorizontal, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WorldMap, type MapPoint } from "@/components/ironkarta/world-map";
import { AddPoint } from "@/components/ironkarta/add-point";
import { SurnameSuggest } from "@/components/ironkarta/surname-suggest";
import { WriteButton } from "@/components/messaging/write-button";
import { catalogQuery } from "@/lib/catalog-query";
import { placeQuestionQuery } from "@/lib/participant-query";
import { useParticipant } from "@/hooks/use-participant";
import { samePlace } from "@/lib/mark-claim";
import { DataError, DataNotFound } from "@/components/ironkarta/data-boundaries";
import { pageHead } from "@/data/demo";
import { matchesSurname } from "@/lib/catalog-rules";
import { collectVillages, villageByName } from "@/lib/villages";
import { familiesCount as familiesLabel, groupVillages, sameSpot, villageEntries, type MapVillage } from "@/lib/map-villages";
import { inAbkhazia, ossetiaFocus, placeFocus } from "@/data/village-places";
import { boundsFocus, marksFocus } from "@/lib/map-geo";
import { familyPath } from "@/lib/family-path";
import { familyKey as familyKeyOf } from "@/lib/family-normalization";
import { ABANDONED_STATE_LABEL, abandonedName, abandonedPointId, abandonedQuery, abandonedUrl, matchAbandoned, VILLAGE_FILTERS, type AbandonedVillage, type VillageFilter } from "@/lib/abandoned";
import { UNPLACED, unplacedPointId, type UnplacedVillage } from "@/lib/unplaced";
import { familiesByKey, MONUMENT_FILTERS, MONUMENT_KIND_LABEL, monumentFamilies, monumentPointId, monumentsQuery, monumentStatus, monumentUrl, type Monument, type MonumentFilter } from "@/lib/monuments";

type MapMode = "settlements" | "families" | "history" | "monuments";

function mapMode(value: unknown): MapMode {
  if (value === "families" || value === "participants") return "families";
  if (value === "history") return "history";
  if (value === "monuments") return "monuments";
  if (value === "settlements") return "settlements";
  return "families";
}

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { point?: string | undefined; q?: string; mode?: MapMode; intro?: 1 | undefined; family?: string | undefined; kind?: MonumentFilter | undefined; villages?: VillageFilter | undefined } => ({
    villages: VILLAGE_FILTERS.some((item) => item.id !== "all" && item.id === search["villages"]) ? (search["villages"] as VillageFilter) : undefined,
    kind: MONUMENT_FILTERS.some((item) => item.id !== "all" && item.id === search["kind"]) ? (search["kind"] as MonumentFilter) : undefined,
    point: typeof search["point"] === "string" ? search["point"] : undefined,
    family: typeof search["family"] === "string" && search["family"].trim() ? search["family"].trim().toLocaleLowerCase("ru").slice(0, 120) : undefined,
    intro: search["intro"] === 1 || search["intro"] === "1" ? 1 : undefined,
    q: typeof search["q"] === "string" ? search["q"] : "",
    mode: mapMode(search["mode"]),
  }),
  loaderDeps: ({ search }) => ({
    compact: (search.mode ?? "families") === "families" && !search.family && !search.q,
  }),
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(catalogQuery("", deps.compact ? "pins" : "map"));
  },
  head: () => pageHead("Иронкарта · цифровая карта Осетии", "Цифровая карта Осетии: селения, фамилии, опубликованные истории и одобренные отметки участников."),
  component: MapHome,
  errorComponent: DataError,
  notFoundComponent: DataNotFound,
});

function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}

function matchesVillage(village: MapVillage, query: string) {
  const haystack = [village.name, ...village.families.map((family) => family.name)].join(" ").toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function matchesAbandoned(village: AbandonedVillage, query: string) {
  const haystack = [village.name, village.gorge ?? "", village.society ?? "", ...(village.families ?? []).map((item) => item.n)].join(" ").toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function matchesUnplaced(village: UnplacedVillage, query: string) {
  const haystack = [village.name, village.gorge, village.society, ...village.families.map((item) => item.n)].join(" ").toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function matchesMonument(monument: Monument, query: string) {
  const haystack = [monument.name, monument.gorge ?? "", monument.society ?? "", ...(monument.families ?? []).map((item) => item.n)].join(" ").toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function MapHome() {
  const { compact } = Route.useLoaderDeps();
  const { data: base } = useSuspenseQuery(catalogQuery("", compact ? "pins" : "map"));
  // Keep the controlled input responsive while the first search loads the full map.
  const [draft, setDraft] = useState<{ value: string } | null>(null);
  const [searchIntent, setSearchIntent] = useState(false);
  const extended = useQuery({ ...catalogQuery(), enabled: compact && searchIntent });
  const data = (compact && searchIntent && extended.data) || base;
  const { user } = useParticipant();
  const placeAsk = useQuery({ ...placeQuestionQuery(), enabled: Boolean(user) });
  const { point, q: query = "", mode = "families", intro, family: familySlug, kind: monumentKind, villages: villageFilter } = Route.useSearch();
  // ?family=<slug>: путь фамилии. Slug из ссылки сверяется с каталогом (латиница или кириллица).
  const pathFamily = familySlug ? (data.allFamilies.find((item) => item.slug === familySlug || item.name.toLocaleLowerCase("ru") === familySlug) ?? null) : null;
  const q = pathFamily && !query ? pathFamily.name : query;
  const navigate = Route.useNavigate();
  const [add, setAdd] = useState(false);
  const [filters, setFilters] = useState(false);
  const [country, setCountry] = useState("");
  const [expanded, setExpanded] = useState(false);
  // Одно село = одна точка (pravila-ironkarta.md, п. 6): записи фамилий об одном селе слиты, в подписи только название.
  const villageRecords = useMemo(() => collectVillages(data.allFamilies, data.details), [data.allFamilies, data.details]);
  const allVillages = useMemo(() => groupVillages(villageEntries(data.allFamilies, data.details).entries)
    .filter(village => !inAbkhazia(village.latitude, village.longitude)), [data.allFamilies, data.details]);
  const villages = allVillages.filter(village => matchesVillage(village, q));
  // Страница селения есть у записи с тем же названием (страницы селений строятся по записям фамилий).
  const villagePage = (village: MapVillage) => villageByName(villageRecords, village.name)?.slug ?? null;
  const villagePins: MapPoint[] = villages.map((village) => ({
    id: village.id,
    family: village.name,
    slug: villagePage(village) ?? "",
    country: "Осетия",
    city: village.name,
    latitude: village.latitude,
    longitude: village.longitude,
    note: village.families.map((family) => family.name).join(", "),
    families: village.families.map(({ name, slug }) => ({ name, slug })),
    ...(village.note ? { caption: village.note } : {}),
  }));
  // Покинутые сёла («Потерянная Осетия»): совпавшее с уже стоящим селением помечает его точку, остальные — свои точки.
  const abandonedData = useQuery({ ...abandonedQuery(), enabled: mode === "settlements" });
  const abandonedAll = (abandonedData.data ?? []).filter((item) => matchesAbandoned(item, q));
  // Точка «Верхний или Нижний» стоит между двумя сёлами: с покинутым селом по названию её не сводим.
  const { byPoint: abandonedAt, standalone: abandonedOwn } = matchAbandoned(villagePins.filter((pin) => !pin.caption), abandonedAll);
  const settlementPins: MapPoint[] = [
    ...villagePins
      .map((pin) => (abandonedAt.has(pin.id) ? { ...pin, abandoned: abandonedAt.get(pin.id)!.state } : pin))
      .filter((pin) => (villageFilter === "alive" ? !pin.abandoned : villageFilter === "abandoned" ? pin.abandoned : true)),
    ...(villageFilter === "alive"
      ? []
      : abandonedOwn.map((item) => ({ id: abandonedPointId(item), family: abandonedName(item), slug: "", country: "Осетия", city: abandonedName(item), latitude: item.lat, longitude: item.lng, abandoned: item.state }))),
  ];
  // Сёла без точки (src/data/sela-bez-tochki.json): только в списке и в карточке, на карте их нет.
  const unplaced = mode === "settlements" && villageFilter !== "alive" ? UNPLACED.filter((item) => matchesUnplaced(item, q)) : [];
  const selectedUnplaced = mode === "settlements" && point ? UNPLACED.find((item) => unplacedPointId(item) === point) : undefined;
  const abandonedCount = abandonedAt.size + abandonedOwn.length + unplaced.length;
  const selectedAbandoned: AbandonedVillage | undefined = mode === "settlements" && point ? (abandonedAt.get(point) ?? abandonedOwn.find((item) => abandonedPointId(item) === point)) : undefined;
  const byId = useMemo(() => new Map(data.allFamilies.map(f => [f.id, f])), [data.allFamilies]);
  const cities = data.cities.flatMap((city) => {
    const families = pathFamily ? city.families.filter((family) => family.id === pathFamily.id) : city.families;
    if (!families.length) return [];
    const next = families.length === city.families.length ? city : { ...city, families, count: families.reduce((sum, family) => sum + family.count, 0) };
    if (country && next.country !== country) return [];
    if (pathFamily || (!q && mode !== "history")) return [next];
    const familyHit = next.families.some((family) =>
      matchesSurname(byId.get(family.id) ?? { id: family.id, name: family.name, slug: family.slug, aliases: [] }, q),
    );
    const placeHit = [next.city ?? "", next.country].some((value) => value.toLowerCase().includes(q.toLowerCase()));
    if (!familyHit && !placeHit) return [];
    if (mode === "history" && !next.families.some((family) => data.cards.some((card) => card.family_id === family.id))) return [];
    return [next];
  });
  // Памятники грузятся отдельным файлом только на этой вкладке.
  const monumentData = useQuery({ ...monumentsQuery(), enabled: mode === "monuments" });
  const monuments = (monumentData.data ?? []).filter((item) => (!monumentKind || item.kind === monumentKind) && matchesMonument(item, q));
  const monumentPins: MapPoint[] = monuments.map((item) => ({ id: monumentPointId(item), family: item.name, slug: "", country: "Осетия", city: item.name, latitude: item.lat, longitude: item.lng, monument: item.kind }));
  const selectedMonument = mode === "monuments" ? (monumentData.data ?? []).find((item) => monumentPointId(item) === point) : undefined;
  const familyByKey = useMemo(() => familiesByKey(data.allFamilies), [data.allFamilies]);
  const familyPins: MapPoint[] = cities.flatMap((city) => {
    if (city.latitude == null || city.longitude == null || inAbkhazia(city.latitude, city.longitude)) return [];
    const only = city.families.length === 1 ? city.families[0] : undefined;
    return [{
      id: city.id,
      family: only?.name ?? city.city ?? city.country,
      slug: only?.slug ?? "",
      country: city.country,
      city: city.city,
      latitude: city.latitude,
      longitude: city.longitude,
      count: city.count,
      note: city.families.map((family) => family.name).join(", "),
      families: city.families.map(({ name, slug }) => ({ name, slug })),
    }];
  });
  const points = mode === "settlements" ? settlementPins : mode === "monuments" ? monumentPins : familyPins;
  const selectedCity = cities.find((city) => city.id === point);
  useEffect(() => {
    if (!placeAsk.data?.ask) return;
    const city = cities.find((item) => samePlace(item.country, placeAsk.data.country) && samePlace(item.city, placeAsk.data.city));
    if (!city || point === city.id) return;
    void navigate({ search: (prev) => ({ ...prev, mode: "families", point: city.id }), replace: true });
  }, [placeAsk.data, cities, point, navigate]);
  const selectedVillage = villages.find((village) => village.id === point);
  const selectedVillagePage = selectedVillage ? villagePage(selectedVillage) : null;
  // Сёла в одной точке (своих координат у одного из них нет): в карточке каждое своей строкой.
  const selectedSpot = selectedVillage ? [selectedVillage, ...sameSpot(villages, selectedVillage)] : [];
  const countriesCount = new Set(cities.map((city) => city.country)).size;
  const markTotal = cities.reduce((sum, city) => sum + city.count, 0);
  // Отметки переписи без аккаунтов, поэтому счётчик показывает фамилии на карте, а не зарегистрированных участников.
  // На вкладке «Селения» — фамилии найденных сёл; на остальных — фамилии отметок.
  const familiesCount = mode === "settlements" ? new Set(villages.flatMap((village) => village.families.map((family) => family.id))).size : new Set(cities.flatMap((city) => city.families.map((family) => family.id))).size;
  // Подсказки селений в поиске: живые сёла карты и покинутые сёла «Потерянной Осетии» (по всем, без фильтра запроса).
  const placeSuggestions = useMemo(() => {
    const alive = allVillages.map((village) => ({ id: village.id, name: village.name, hint: village.note ? "селение, по источнику не ясно" : "селение на карте" }));
    const seen = new Set(alive.map((item) => item.name.toLocaleLowerCase("ru")));
    const gone = (abandonedData.data ?? []).filter((item) => !seen.has(abandonedName(item).toLocaleLowerCase("ru"))).map((item) => ({ id: abandonedPointId(item), name: abandonedName(item), hint: "покинутое село" }));
    const noPoint = UNPLACED.map((item) => ({ id: unplacedPointId(item), name: `${item.name} (${item.gorge})`, hint: "покинутое село, координаты уточняются" }));
    return [...alive, ...gone, ...noPoint];
  }, [allVillages, abandonedData.data]);
  const countries = [...new Set(data.cities.map((city) => city.country))].sort();
  const selectedCenter = selectedAbandoned && !selectedVillage ? { latitude: selectedAbandoned.lat, longitude: selectedAbandoned.lng } : selectedMonument ? { latitude: selectedMonument.lat, longitude: selectedMonument.lng } : selectedVillage ? { latitude: selectedVillage.latitude, longitude: selectedVillage.longitude } : selectedCity?.latitude != null && selectedCity.longitude != null ? { latitude: selectedCity.latitude, longitude: selectedCity.longitude } : null;
  const path = pathFamily && mode === "families" ? familyPath(pathFamily, data.details.find((row) => row.family_id === pathFamily.id), cities.flatMap((city) => {
    const row = city.families.find((family) => family.id === pathFamily.id);
    return row && city.latitude != null && city.longitude != null ? [{ country: city.country, city: city.city, latitude: city.latitude, longitude: city.longitude, weight: row.count }] : [];
  })) : null;
  const closePath = () => void navigate({ search: (prev) => ({ ...prev, q: "", family: undefined, point: undefined }), replace: true });
  const focus =
    mode === "settlements" || mode === "monuments"
      ? selectedCenter
        ? placeFocus(selectedCenter.latitude, selectedCenter.longitude)
        : (mode === "settlements" ? boundsFocus(settlementPins, 1.2, 1.6) : mode === "monuments" ? boundsFocus(monumentPins, 1.2, 1.6) : null) ?? ossetiaFocus
      : selectedCenter
        ? placeFocus(selectedCenter.latitude, selectedCenter.longitude)
        : marksFocus(points);
  // По ссылке вида /?mode=monuments активная вкладка на телефоне может оказаться за краем строки вкладок.
  useEffect(() => {
    const tab = document.querySelector<HTMLElement>('.map-search-panel .pill-tabs [aria-selected="true"]');
    const row = tab?.parentElement;
    if (!tab || !row) return;
    const [t, r] = [tab.getBoundingClientRect(), row.getBoundingClientRect()];
    if (t.right > r.right || t.left < r.left) row.scrollLeft += t.left - r.left - 8;
  }, [mode]);
  const tabs = [
    { id: "families", label: "Фамилии", icon: Library },
    { id: "settlements", label: "Селения", icon: MapPin },
    { id: "history", label: "История", icon: BookOpen },
    { id: "monuments", label: "Памятники", icon: Landmark },
  ] as const;

  return (
    <main className="map-app">
      <div className="map-search-panel" onFocusCapture={e => { if (e.target instanceof HTMLInputElement) setSearchIntent(true); }}>
        <SurnameSuggest
          label="Поиск селения или фамилии"
          value={draft?.value ?? q}
          families={data.allFamilies}
          onChange={(value) => {
            const edit = { value };
            setDraft(edit);
            void navigate({
              search: (prev) => ({ ...prev, q: value, family: undefined, point: undefined }),
              replace: true,
            }).finally(() => setDraft(current => current === edit ? null : current));
          }}
          onPick={(family) => void navigate({ search: (prev) => ({ ...prev, q: family.name, family: family.slug, mode: "families", point: undefined }) })}
          places={placeSuggestions}
          onPlace={(id) => void navigate({ search: (prev) => ({ ...prev, mode: "settlements", q: placeSuggestions.find((item) => item.id === id)?.name ?? prev.q ?? "", family: undefined, point: id }) })}
          pickHint="путь на карте"
          trailing={
            <Button variant="ghost" size="icon" aria-label="Фильтры карты" onClick={() => setFilters((value) => !value)}>
              <SlidersHorizontal />
            </Button>
          }
        >
          <Search aria-hidden />
        </SurnameSuggest>
        <div className="pill-tabs" role="tablist" aria-label="Фильтры карты">
          {tabs.map((tab) => (
            <Button
              key={tab.id}
              role="tab"
              aria-selected={mode === tab.id}
              variant={mode === tab.id ? "default" : "outline"}
              onClick={() => void navigate({ search: (prev) => ({ ...prev, mode: tab.id, point: undefined }) })}
            >
              <tab.icon />
              {tab.label}
            </Button>
          ))}
        </div>
        {mode === "settlements" && (
          <div className="monument-chips village-chips" role="group" aria-label="Какие селения показать">
            {VILLAGE_FILTERS.map((item) => {
              const active = (villageFilter ?? "all") === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`monument-chip tone-${item.id}`}
                  aria-pressed={active}
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, villages: item.id === "all" ? undefined : item.id, point: undefined }), replace: true })}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
        {mode === "monuments" && (
          <div className="monument-chips" role="group" aria-label="Тип памятника">
            {MONUMENT_FILTERS.map((item) => {
              const active = (monumentKind ?? "all") === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="monument-chip"
                  aria-pressed={active}
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, kind: item.id === "all" ? undefined : item.id, point: undefined }), replace: true })}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
        {filters && mode !== "settlements" && mode !== "monuments" && (
          <label className="field country-filter">
            <span>Страна</span>
            <select value={country} onChange={(event) => setCountry(event.target.value)}>
              <option value="">Все страны</option>
              {countries.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <WorldMap
        points={points}
        selected={point ?? ""}
        showPopup={false}
        focus={focus}
        // Интро только на общем виде фамилий: не при переходе по ссылке на точку, фамилию или селение.
        path={path}
        intro={mode === "families" && !point && !q && !country && !pathFamily ? { marks: markTotal, countries: countriesCount } : null}
        introReplay={intro === 1}
        onSelect={(item) => {
          setExpanded(false);
          void navigate({ search: (prev) => ({ ...prev, point: item.id }) });
        }}
      />
      <section
        className={`map-bottom-sheet ${expanded ? "is-expanded" : ""}`}
        aria-label="Карточка карты"
        onTouchStart={(event) => {
          event.currentTarget.dataset["startY"] = String(event.touches[0]?.clientY ?? 0);
        }}
        onTouchEnd={(event) => {
          const delta = Number(event.currentTarget.dataset["startY"]) - (event.changedTouches[0]?.clientY ?? 0);
          if (Math.abs(delta) > 40) setExpanded(delta > 0);
        }}
      >
        <Button variant="ghost" className="sheet-handle" aria-label={expanded ? "Свернуть карточку" : "Развернуть карточку"} onClick={() => setExpanded((value) => !value)}>
          <span />
        </Button>
        {selectedMonument ? (
          <div className="selected-point-row monument-card">
            <span className="min-w-0">
              <strong>{selectedMonument.name}</strong>
              <small className="monument-meta">
                <Landmark />
                {MONUMENT_KIND_LABEL[selectedMonument.kind]}
                {selectedMonument.status ? ` · ${monumentStatus(selectedMonument.status)}` : ""}
              </small>
              {(selectedMonument.gorge || selectedMonument.society) && (
                <small className="monument-meta">
                  <MapPin />
                  {[selectedMonument.gorge, selectedMonument.society].filter(Boolean).join(" · ")}
                </small>
              )}
              {selectedMonument.condition && <small className="monument-meta">Состояние: {selectedMonument.condition.replace(/ состояние$/, "")}</small>}
              {!!selectedMonument.families?.length && (
                <span className="monument-families">
                  <span className="monument-families-label">{selectedMonument.families.length > 1 ? "Фамилии:" : "Фамилия:"}</span>{" "}
                  {monumentFamilies(selectedMonument, familyByKey).map((item, index) => (
                    <span key={`${index}:${item.label}`}>
                      {index ? ", " : ""}
                      {item.family ? (
                        <Link to="/surname/$slug" params={{ slug: item.family.slug }}>
                          {item.label}
                        </Link>
                      ) : (
                        item.label
                      )}
                    </span>
                  ))}
                </span>
              )}
              <a className="family-path-link" href={monumentUrl(selectedMonument)} target="_blank" rel="noreferrer">
                Смотреть на «Потерянной Осетии»
                <ExternalLink />
              </a>
            </span>
            <Button variant="ghost" size="icon" aria-label="Закрыть карточку памятника" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
              <X />
            </Button>
          </div>
        ) : selectedUnplaced ? (
          <div className="selected-point-row monument-card abandoned-card">
            <span className="min-w-0">
              <strong>{selectedUnplaced.name}</strong>
              <small className="monument-meta">
                <span className={`abandoned-glyph is-${selectedUnplaced.state}`} aria-hidden />
                Покинутое село · {ABANDONED_STATE_LABEL[selectedUnplaced.state]}
              </small>
              <small className="monument-meta">
                <MapPin />
                {selectedUnplaced.gorge} · {selectedUnplaced.society}
              </small>
              <small className="monument-meta unplaced-note">Координаты уточняются: точного места нет ни в одном источнике, поэтому на карте точки нет.</small>
              {!!selectedUnplaced.families.length && (
                <span className="monument-families">
                  <span className="monument-families-label">Здесь жили:</span>{" "}
                  {selectedUnplaced.families.map((item, index) => {
                    const family = item.f ? familyByKey.get(familyKeyOf(item.f)) : undefined;
                    return (
                      <span key={item.n}>
                        {index ? ", " : ""}
                        {family ? (
                          <Link to="/surname/$slug" params={{ slug: family.slug }}>
                            {item.n}
                          </Link>
                        ) : (
                          item.n
                        )}
                      </span>
                    );
                  })}
                </span>
              )}
              <span className="monument-families">
                <span className="monument-families-label">Источники:</span> {selectedUnplaced.sources.join("; ")}
              </span>
            </span>
            <Button variant="ghost" size="icon" aria-label="Закрыть карточку села" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
              <X />
            </Button>
          </div>
        ) : selectedAbandoned ? (
          <div className="selected-point-row monument-card abandoned-card">
            <span className="min-w-0">
              <strong>{selectedVillage?.name ?? abandonedName(selectedAbandoned)}</strong>
              <small className="monument-meta">
                <span className={`abandoned-glyph is-${selectedAbandoned.state}`} aria-hidden />
                Покинутое село · {ABANDONED_STATE_LABEL[selectedAbandoned.state]}
              </small>
              {(selectedAbandoned.gorge || selectedAbandoned.society) && (
                <small className="monument-meta">
                  <MapPin />
                  {[selectedAbandoned.gorge, selectedAbandoned.society].filter(Boolean).join(" · ")}
                </small>
              )}
              {selectedVillage && (
                <span className="monument-families">
                  <span className="monument-families-label">Фамилии отсюда:</span>{" "}
                  {selectedVillage.families.map((family, index) => (
                    <span key={family.id}>
                      {index ? ", " : ""}
                      <Link to="/surname/$slug" params={{ slug: family.slug }}>
                        {family.name}
                      </Link>
                      {selectedVillage.familyNotes?.[family.id] ? ` (${selectedVillage.familyNotes[family.id]})` : ""}
                    </span>
                  ))}
                </span>
              )}
              {!!selectedAbandoned.families?.length && (
                <span className="monument-families">
                  <span className="monument-families-label">{selectedVillage ? "По «Потерянной Осетии»:" : "Здесь жили:"}</span>{" "}
                  {selectedAbandoned.families.map((item, index) => {
                    const family = item.f ? familyByKey.get(familyKeyOf(item.f)) : undefined;
                    return (
                      <span key={`${index}:${item.n}`}>
                        {index ? ", " : ""}
                        {family ? (
                          <Link to="/surname/$slug" params={{ slug: family.slug }}>
                            {item.n}
                          </Link>
                        ) : (
                          item.n
                        )}
                      </span>
                    );
                  })}
                </span>
              )}
              {!!selectedAbandoned.monuments?.length && (
                <span className="monument-families abandoned-monuments">
                  <span className="monument-families-label">Памятники:</span>{" "}
                  {selectedAbandoned.monuments.map((item, index) => (
                    <span key={item.id}>
                      {index ? ", " : ""}
                      <Link to="/" search={{ mode: "monuments", point: `monument:${item.id}` }}>
                        {item.name.replace(/^[^.]+\.\s*/, "") || item.name}
                      </Link>
                    </span>
                  ))}
                </span>
              )}
              {selectedVillagePage && (
                <Link className="family-path-link" to="/village/$slug" params={{ slug: selectedVillagePage }}>
                  Страница селения
                  <ChevronRight />
                </Link>
              )}
              <a className="family-path-link" href={abandonedUrl(selectedAbandoned)} target="_blank" rel="noreferrer">
                Смотреть на «Потерянной Осетии»
                <ExternalLink />
              </a>
              {selectedSpot.slice(1).map((village) => {
                // Село без своих координат в той же точке: своей строкой, как в карточке живого села.
                const page = villagePage(village);
                return (
                  <span key={village.id} className="village-card-row is-next">
                    <strong>{village.name}</strong>
                    {village.approx && <small className="monument-meta">Своих координат в источниках пока нет, стоит в одной точке с соседним селом</small>}
                    <span className="monument-families">
                      <span className="monument-families-label">{familiesLabel(village.families.length)}:</span>{" "}
                      {village.families.map((family, i) => (
                        <span key={family.id}>
                          {i ? ", " : ""}
                          <Link to="/surname/$slug" params={{ slug: family.slug }}>
                            {family.name}
                          </Link>
                        </span>
                      ))}
                    </span>
                    {page && (
                      <Link className="family-path-link" to="/village/$slug" params={{ slug: page }}>
                        Страница селения {village.name}
                        <ChevronRight />
                      </Link>
                    )}
                  </span>
                );
              })}
            </span>
            <Button variant="ghost" size="icon" aria-label="Закрыть карточку села" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
              <X />
            </Button>
          </div>
        ) : selectedVillage ? (
          <div className="selected-point-row village-card">
            <span className="min-w-0">
              {selectedSpot.map((village, index) => {
                const page = villagePage(village);
                return (
                  <span key={village.id} className={index ? "village-card-row is-next" : "village-card-row"}>
                    <strong>{village.name}</strong>
                    {village.note && <small className="village-note">{village.note}</small>}
                    {village.approx && <small className="village-note">Своих координат в источниках пока нет, стоит в одной точке с соседним селом</small>}
                    <small>
                      <MapPin />
                      {familiesLabel(village.families.length)}
                    </small>
                    <span className="monument-families">
                      <span className="monument-families-label">Фамилии отсюда:</span>{" "}
                      {village.families.map((family, i) => (
                        <span key={family.id}>
                          {i ? ", " : ""}
                          <Link to="/surname/$slug" params={{ slug: family.slug }}>
                            {family.name}
                          </Link>
                          {village.familyNotes?.[family.id] ? ` (${village.familyNotes[family.id]})` : ""}
                        </span>
                      ))}
                    </span>
                    {page && (
                      <Link className="family-path-link" to="/village/$slug" params={{ slug: page }}>
                        Страница селения {selectedSpot.length > 1 ? village.name : ""}
                        <ChevronRight />
                      </Link>
                    )}
                  </span>
                );
              })}
            </span>
            <Button variant="ghost" size="icon" aria-label="Закрыть карточку селения" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
              <X />
            </Button>
          </div>
        ) : selectedCity ? (
          <>
            <div className="selected-point-row">
              <span className="min-w-0 city-point">
                <strong>{selectedCity.city || selectedCity.country}</strong>
                {selectedCity.city ? (
                  <small>
                    <MapPin />
                    {selectedCity.country} · {selectedCity.city}
                  </small>
                ) : null}
                <small>
                  {selectedCity.count} {plural(selectedCity.count, "отметка", "отметки", "отметок")}
                </small>
                <span className="monument-families">
                  {selectedCity.families.map((family, index) => (
                    <span key={family.id}>
                      {index ? ", " : ""}
                      <Link to="/surname/$slug" params={{ slug: family.slug }}>
                        {family.name}
                      </Link>
                      {` (${family.count})`}
                    </span>
                  ))}
                </span>
              </span>
              <Button variant="ghost" size="icon" aria-label="Закрыть карточку точки" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
                <X />
              </Button>
            </div>
            {selectedCity.families.length === 1 && selectedCity.families[0]?.pointId ? (
              <div className="sheet-actions">
                <WriteButton pointId={selectedCity.families[0].pointId} />
              </div>
            ) : null}
          </>
        ) : path ? (
          <>
            <div className="selected-point-row family-path-card" role="status">
              <span className="min-w-0">
                <strong>
                  {path.family}
                  {path.villages.length ? (
                    <span className="family-path-from">
                      {" "}
                      · родом из {path.villages.map((village) => village.name).join(", ")}
                      {path.source ? (
                        <>
                          {" · "}
                          <a className="family-path-source" href={path.source.url} target="_blank" rel="noreferrer">
                            {path.source.credit}
                          </a>
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </strong>
                {!path.villages.length ? (
                  <small>Родовое селение пока не указано</small>
                ) : path.fromVladikavkaz ? (
                  <small>Селения пока нет на карте, дуги идут из Владикавказа</small>
                ) : path.villages.some((village) => village.approx) ? (
                  <small>Точка селения приблизительная</small>
                ) : null}
                <small className="family-path-stats">
                  <MapPin />
                  {path.cities} {plural(path.cities, "город", "города", "городов")} · {path.countries} {plural(path.countries, "страна", "страны", "стран")}
                </small>
                <Link className="family-path-link" to="/surname/$slug" params={{ slug: path.slug }}>
                  История фамилии
                  <ChevronRight />
                </Link>
              </span>
              <Button variant="ghost" size="icon" aria-label="Закрыть путь фамилии" onClick={closePath}>
                <X />
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="sheet-statistics-line">
              {mode === "settlements" && villageFilter === "abandoned" ? (
                <>
                  <span>
                    <MapPin />
                    {abandonedData.isPending ? "Загружаем покинутые сёла…" : `${abandonedCount} ${plural(abandonedCount, "покинутое село", "покинутых села", "покинутых сёл")}`}
                  </span>
                  <span>·</span>
                  <a className="monument-source" href="https://lostosetia.ru/" target="_blank" rel="noreferrer">
                    по «Потерянной Осетии»
                  </a>
                  {unplaced.length > 0 && <span>и книгам</span>}
                </>
              ) : mode === "settlements" ? (
                <>
                  <span>
                    <MapPin />
                    {villageFilter === "alive"
                      ? `${villagePins.length - abandonedAt.size} ${plural(villagePins.length - abandonedAt.size, "селение", "селения", "селений")}`
                      : `${villagePins.length + abandonedOwn.length + unplaced.length} ${plural(villagePins.length + abandonedOwn.length + unplaced.length, "селение", "селения", "селений")}`}
                  </span>
                  <span>·</span>
                  <span>
                    <Users />
                    {familiesCount} {plural(familiesCount, "фамилия", "фамилии", "фамилий")}
                  </span>
                </>
              ) : mode === "monuments" ? (
                <>
                  <span>
                    <Landmark />
                    {monumentData.isPending ? "Загружаем памятники…" : monumentData.isError ? "Не удалось загрузить памятники" : `${monuments.length} ${plural(monuments.length, "памятник", "памятника", "памятников")}`}
                  </span>
                  <span>·</span>
                  <a className="monument-source" href="https://lostosetia.ru/" target="_blank" rel="noreferrer">
                    по «Потерянной Осетии»
                  </a>
                </>
              ) : (
                <>
                  <span>
                    <Globe2 />
                    {countriesCount} {plural(countriesCount, "страна", "страны", "стран")}
                  </span>
                  <span>·</span>
                  <span>
                    <MapPin />
                    {markTotal} {plural(markTotal, "отметка", "отметки", "отметок")}
                  </span>
                  <span>·</span>
                  <span>
                    <Users />
                    {familiesCount} {plural(familiesCount, "фамилия", "фамилии", "фамилий")}
                  </span>
                </>
              )}
            </p>
            {mode !== "monuments" && (
              <Button className="w-full sheet-add" onClick={() => setAdd(true)}>
                <Plus />
                Добавить свою точку
              </Button>
            )}
          </>
        )}
        {expanded && (
          <div className="sheet-results">
            {mode === "monuments" &&
              monuments.map((item) => (
                <button key={item.id} type="button" className="app-list-row" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: monumentPointId(item) }) })}>
                  <span className="list-copy">
                    <strong>{item.name}</strong>
                    <small>
                      {MONUMENT_KIND_LABEL[item.kind]}
                      {item.gorge ? ` · ${item.gorge}` : ""}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {mode === "monuments" && monumentData.isSuccess && !monuments.length && <p className="app-empty">Ничего не найдено</p>}
            {mode === "settlements" &&
              villageFilter === "abandoned" &&
              [...abandonedAt.entries()].map(([pointId, item]) => ({ pointId, item })).concat(abandonedOwn.map((item) => ({ pointId: abandonedPointId(item), item }))).map(({ pointId, item }) => (
                <button key={pointId} type="button" className="app-list-row" data-point={pointId} onClick={() => void navigate({ search: (prev) => ({ ...prev, point: pointId }) })}>
                  <span className="list-copy">
                    <strong>{abandonedName(item)}</strong>
                    <small>
                      {ABANDONED_STATE_LABEL[item.state]}
                      {item.gorge ? ` · ${item.gorge}` : ""}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {mode === "settlements" &&
              villageFilter !== "abandoned" &&
              villages.map((village) => (
                <button key={village.id} type="button" className="app-list-row" data-point={village.id} onClick={() => void navigate({ search: (prev) => ({ ...prev, point: village.id }) })}>
                  <span className="list-copy">
                    <strong>{village.name}</strong>
                    {village.note && <small>{village.note}</small>}
                    <small>{familiesLabel(village.families.length)}: {village.families.map((family) => family.name).join(", ")}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {mode === "settlements" &&
              unplaced.map((item) => (
                <button key={unplacedPointId(item)} type="button" className="app-list-row" data-point={unplacedPointId(item)} onClick={() => void navigate({ search: (prev) => ({ ...prev, point: unplacedPointId(item) }) })}>
                  <span className="list-copy">
                    <strong>{item.name}</strong>
                    <small>
                      {ABANDONED_STATE_LABEL[item.state]} · {item.gorge} · координаты уточняются
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {mode === "history" &&
              data.allFamilies
                .filter((family) => data.cards.some((card) => card.family_id === family.id) && matchesSurname(family, q))
                .map((family) => (
                  <Link key={family.id} className="app-list-row" to="/surname/$slug" params={{ slug: family.slug }}>
                    <span className="list-copy">
                      <strong>{family.name}</strong>
                      <small>{data.cards.find((card) => card.family_id === family.id)?.title}</small>
                    </span>
                    <ChevronRight />
                  </Link>
                ))}
            {mode === "families" &&
              cities.map((city) => (
                <button key={city.id} type="button" className="app-list-row" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: city.id }) })}>
                  <span className="list-copy">
                    <strong>{city.city || city.country}</strong>
                    <small>
                      {city.country}
                      {city.city ? ` · ${city.families.map((family) => family.name).slice(0, 4).join(", ")}` : ""}
                      {city.families.length > 4 ? ` и ещё ${city.families.length - 4}` : ""}
                      {` · ${city.count}`}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {mode !== "monuments" && !points.length && mode !== "history" && <p className="app-empty">Пока нет данных. Дополните историю</p>}
            {mode === "settlements" && !villages.length && <p className="app-empty">Пока нет данных. Дополните историю</p>}
          </div>
        )}
      </section>
      <Dialog open={add} onOpenChange={setAdd}>
        <DialogContent className="point-dialog">
          <DialogHeader>
            <DialogTitle>Своя отметка на карте</DialogTitle>
          </DialogHeader>
          <AddPoint />
        </DialogContent>
      </Dialog>
    </main>
  );
}
