import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BookOpen, ChevronRight, Globe2, Landmark, Library, MapPin, Plus, Search, SlidersHorizontal, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WorldMap, type MapPoint } from "@/components/ironkarta/world-map";
import { AddPoint } from "@/components/ironkarta/add-point";
import { SurnameSuggest } from "@/components/ironkarta/surname-suggest";
import { WriteButton } from "@/components/messaging/write-button";
import { catalogQuery } from "@/lib/catalog-query";
import { DataError, DataNotFound } from "@/components/ironkarta/data-boundaries";
import { pageHead } from "@/data/demo";
import { matchesSurname } from "@/lib/catalog-rules";
import { collectVillages, placeKey, type VillageRecord } from "@/lib/villages";
import { inAbkhazia, ossetiaFocus, placeFocus, villageCenter } from "@/data/village-places";
import { boundsFocus, marksFocus } from "@/lib/map-geo";
import { familyPath } from "@/lib/family-path";

type MapMode = "settlements" | "families" | "history" | "monuments";

function mapMode(value: unknown): MapMode {
  if (value === "families" || value === "participants") return "families";
  if (value === "history") return "history";
  if (value === "monuments") return "monuments";
  if (value === "settlements") return "settlements";
  return "families";
}

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { point?: string | undefined; q?: string; mode?: MapMode; intro?: 1 | undefined; family?: string | undefined } => ({
    point: typeof search["point"] === "string" ? search["point"] : undefined,
    family: typeof search["family"] === "string" && search["family"].trim() ? search["family"].trim().toLocaleLowerCase("ru").slice(0, 120) : undefined,
    intro: search["intro"] === 1 || search["intro"] === "1" ? 1 : undefined,
    q: typeof search["q"] === "string" ? search["q"] : "",
    mode: mapMode(search["mode"]),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery()),
  head: () => pageHead("Иронкарта — цифровая карта Осетии", "Цифровая карта Осетии: селения, фамилии, опубликованные истории и одобренные отметки участников."),
  component: MapHome,
  errorComponent: DataError,
  notFoundComponent: DataNotFound,
});

function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}

function matchesVillage(village: VillageRecord, query: string) {
  const haystack = [village.name, village.region, ...village.families.map((family) => family.name)].join(" ").toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function MapHome() {
  const { data } = useSuspenseQuery(catalogQuery());
  const { point, q: query = "", mode = "families", intro, family: familySlug } = Route.useSearch();
  // ?family=<slug>: путь фамилии. Slug из ссылки сверяется с каталогом (латиница или кириллица).
  const pathFamily = familySlug ? (data.allFamilies.find((item) => item.slug === familySlug || item.name.toLocaleLowerCase("ru") === familySlug) ?? null) : null;
  const q = pathFamily && !query ? pathFamily.name : query;
  const navigate = Route.useNavigate();
  const [add, setAdd] = useState(false);
  const [filters, setFilters] = useState(false);
  const [country, setCountry] = useState("");
  const [expanded, setExpanded] = useState(false);
  const villages = collectVillages(data.allFamilies, data.details).filter((village) => matchesVillage(village, q));
  const surnamesAt = (name: string) =>
    villages
      .filter((village) => placeKey(village.name) === placeKey(name))
      .flatMap((village) => village.families.map((family) => family.name))
      .filter((name, index, list) => list.indexOf(name) === index)
      .slice(0, 4)
      .join(", ");
  const villagePins: MapPoint[] = villages.flatMap((village) => {
    if (placeKey(village.region).includes("абхаз")) return [];
    const center = villageCenter(village.name, village.region);
    if (!center || inAbkhazia(center.latitude, center.longitude)) return [];
    return [{ id: `village:${village.slug}`, family: village.name, slug: village.slug, country: village.region || "Осетия", city: village.name, latitude: center.latitude, longitude: center.longitude, note: surnamesAt(village.name) }];
  });
  const marks = data.marks
    .flatMap((mark) => {
      const family = data.allFamilies.find((item) => item.id === mark.family_id);
      return family ? [{ ...mark, family: family.name, slug: family.slug }] : [];
    })
    .filter((mark) => !pathFamily || mark.family_id === pathFamily.id)
    .filter(
      (mark) =>
        pathFamily ? !country || mark.country === country :
        (!country || mark.country === country) &&
        (matchesSurname(data.allFamilies.find((item) => item.id === mark.family_id) ?? { id: mark.family_id, name: mark.family, slug: mark.slug, aliases: [] }, q) ||
          [mark.city ?? "", mark.country].some((value) => value.toLowerCase().includes(q.toLowerCase()))) &&
        (mode !== "history" || data.cards.some((card) => card.family_id === mark.family_id)),
    );
  const points = mode === "settlements" ? villagePins : mode === "monuments" ? [] : marks.filter((mark) => mark.latitude == null || mark.longitude == null || !inAbkhazia(mark.latitude, mark.longitude));
  const selectedMark = marks.find((mark) => mark.id === point);
  const selectedVillage = villages.find((village) => `village:${village.slug}` === point);
  const countriesCount = new Set(marks.map((mark) => mark.country)).size;
  // Отметки переписи без аккаунтов, поэтому счётчик показывает фамилии на карте, а не зарегистрированных участников.
  const familiesCount = new Set(marks.map((mark) => mark.family_id)).size;
  const countries = [...new Set(data.marks.map((mark) => mark.country))].sort();
  const selectedCenter = selectedVillage ? villageCenter(selectedVillage.name, selectedVillage.region) : selectedMark?.latitude != null && selectedMark.longitude != null ? { latitude: selectedMark.latitude, longitude: selectedMark.longitude } : null;
  const path = pathFamily && mode === "families" ? familyPath(pathFamily, data.details.find((row) => row.family_id === pathFamily.id), points.filter((item) => item.latitude != null && item.longitude != null).map((item) => ({ country: item.country, city: item.city, latitude: item.latitude, longitude: item.longitude }))) : null;
  const closePath = () => void navigate({ search: (prev) => ({ ...prev, q: "", family: undefined, point: undefined }), replace: true });
  const focus =
    mode === "settlements" || mode === "monuments"
      ? selectedCenter
        ? placeFocus(selectedCenter.latitude, selectedCenter.longitude)
        : (mode === "settlements" ? boundsFocus(villagePins, 1.2, 1.6) : null) ?? ossetiaFocus
      : selectedCenter
        ? placeFocus(selectedCenter.latitude, selectedCenter.longitude)
        : marksFocus(points);
  const tabs = [
    { id: "families", label: "Фамилии", icon: Library },
    { id: "settlements", label: "Селения", icon: MapPin },
    { id: "history", label: "История", icon: BookOpen },
    { id: "monuments", label: "Памятники", icon: Landmark },
  ] as const;

  return (
    <main className="map-app">
      <div className="map-search-panel">
        <SurnameSuggest
          label="Поиск селения или фамилии"
          value={q}
          families={data.allFamilies}
          onChange={(value) => void navigate({ search: (prev) => ({ ...prev, q: value, family: undefined, point: undefined }), replace: true })}
          onPick={(family) => void navigate({ search: (prev) => ({ ...prev, q: family.name, family: family.slug, mode: "families", point: undefined }) })}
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
        intro={mode === "families" && !point && !q && !country && !pathFamily ? { marks: marks.length, countries: countriesCount } : null}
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
        {selectedVillage ? (
          <div className="selected-point-row">
            <Link className="selected-point-link" to="/village/$slug" params={{ slug: selectedVillage.slug }} aria-label={`Страница селения ${selectedVillage.name}`}>
              <span className="min-w-0">
                <strong>{selectedVillage.name}</strong>
                <small>
                  <MapPin />
                  {selectedVillage.region || "Осетия"}
                </small>
                <small>
                  {selectedVillage.families.length} {plural(selectedVillage.families.length, "фамилия", "фамилии", "фамилий")}
                </small>
              </span>
              <ChevronRight />
            </Link>
            <Button variant="ghost" size="icon" aria-label="Закрыть карточку селения" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
              <X />
            </Button>
          </div>
        ) : selectedMark ? (
          <>
            <div className="selected-point-row">
              <Link className="selected-point-link" to="/surname/$slug" params={{ slug: selectedMark.slug }} aria-label={`Страница фамилии ${selectedMark.family}`}>
                <span className="min-w-0">
                  <strong>{selectedMark.family}</strong>
                  <small>
                    <MapPin />
                    {selectedMark.country}
                    {selectedMark.city ? ` · ${selectedMark.city}` : ""}
                  </small>
                  <small>
                    {marks.filter((item) => item.family_id === selectedMark.family_id && item.city === selectedMark.city && item.country === selectedMark.country).length}{" "}
                    {plural(marks.filter((item) => item.family_id === selectedMark.family_id && item.city === selectedMark.city && item.country === selectedMark.country).length, "отметка", "отметки", "отметок")} в этом городе
                  </small>
                </span>
                <ChevronRight />
              </Link>
              <Button variant="ghost" size="icon" aria-label="Закрыть карточку точки" onClick={() => void navigate({ search: (prev) => ({ ...prev, point: undefined }) })}>
                <X />
              </Button>
            </div>
            <div className="sheet-actions">
              <WriteButton pointId={selectedMark.id} />
            </div>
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
              {mode === "settlements" ? (
                <>
                  <span>
                    <MapPin />
                    {villages.length} {plural(villages.length, "селение", "селения", "селений")}
                  </span>
                  <span>·</span>
                  <span>
                    <Users />
                    {familiesCount} {plural(familiesCount, "фамилия", "фамилии", "фамилий")}
                  </span>
                </>
              ) : mode === "monuments" ? (
                <span>
                  <Landmark />
                  Памятники пока не внесены отдельным слоем
                </span>
              ) : (
                <>
                  <span>
                    <Globe2 />
                    {countriesCount} {plural(countriesCount, "страна", "страны", "стран")}
                  </span>
                  <span>·</span>
                  <span>
                    <MapPin />
                    {marks.length} {plural(marks.length, "отметка", "отметки", "отметок")}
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
            {mode === "monuments" && <p className="app-empty">Башни и памятники появятся здесь, когда их внесут отдельными карточками. Сёла уже есть во вкладке «Селения».</p>}
            {mode === "settlements" &&
              villages.map((village) => (
                <Link key={village.slug} className="app-list-row" to="/village/$slug" params={{ slug: village.slug }}>
                  <span className="list-copy">
                    <strong>{village.name}</strong>
                    <small>
                      {village.region || "Осетия"} · {village.families.length} {plural(village.families.length, "фамилия", "фамилии", "фамилий")}
                    </small>
                  </span>
                  <ChevronRight />
                </Link>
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
              marks.map((mark) => (
                <Link key={mark.id} className="app-list-row" to="/surname/$slug" params={{ slug: mark.slug }}>
                  <span className="list-copy">
                    <strong>{mark.family}</strong>
                    <small>
                      {mark.country} · {mark.city}
                    </small>
                  </span>
                  <ChevronRight />
                </Link>
              ))}
            {mode !== "monuments" && !points.length && mode !== "history" && <p className="app-empty">Пока нет данных — дополните историю</p>}
            {mode === "settlements" && !villages.length && <p className="app-empty">Пока нет данных — дополните историю</p>}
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
