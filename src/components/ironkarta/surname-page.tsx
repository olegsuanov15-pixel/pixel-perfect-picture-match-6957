import { toast } from "sonner";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { censusShort } from "@/lib/family-villages";
import { censusLines, inCensus, villageBlocks, type Credit, type VillageStep } from "@/lib/village-blocks";
import { ArrowLeft, BookOpen, ChevronRight, GitBranch, Landmark, Layers, MapPin, MoreHorizontal, Plus, ScrollText, Share2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddPoint } from "./add-point";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { catalogQuery, familyQuery } from "@/lib/catalog-query";
import { sourceKind } from "@/lib/surname-rules";
import { collectVillages, villageByName } from "@/lib/villages";
import { homePlaces } from "@/data/village-places";
import { abandonedFor, abandonedQuery, type AbandonedVillage } from "@/lib/abandoned";
import { LandscapeHero } from "./landscape-hero";
import { SourceCard } from "./source-card";
import { StorySubmission } from "./story-submission";
import { WorldMap } from "./world-map";
import { RodoslovnayaTab, RodoslovnayaTeaser } from "./rodoslovnaya-tab";
import type { FamilyPlace } from "@/lib/rodoslovnaya";
import { lineageNames } from "@/lib/lineage";
import { BookmarkButton } from "./bookmark-button";
import { NotablePeople } from "./notable-people";
import { NOTABLE_SOURCES, notableRows } from "@/lib/notable";
import { pageSources } from "@/lib/page-sources";
import { cleanQuote, factSource, factsOf, kinLinks, originVersions } from "@/lib/book-facts";
import { BookFactList, BookFactSection, KinshipSection, OriginSection } from "./book-facts";
import { FamilyMentions, FamilySpellings } from "./family-spellings";
import { familiesByKey, MONUMENT_KIND_LABEL, monumentPointId, monumentsOfFamily, monumentsQuery, monumentStatus } from "@/lib/monuments";

export type SurnameTab = "overview" | "tree" | "villages" | "sources";

export function SurnamePage({
  slug,
  tab = "overview",
  onTab,
  embedded = false,
}: {
  slug: string;
  tab?: SurnameTab;
  onTab?: (tab: SurnameTab) => void;
  /** Внутри кабинета «Мой род»: только содержимое вкладки, без шапки и полосы вкладок (они у кабинета свои). */
  embedded?: boolean;
}) {
  const { data } = useSuspenseQuery(familyQuery(slug));
  const catalog = useSuspenseQuery(catalogQuery("", "places"));
  const [selected, setSelected] = useState("");
  const [addPoint, setAddPoint] = useState(false);
  const { family, cards, details, cities, histories } = data;
  // Only approved links with a source; free-text related names in family_details are scanner hints, not shown.
  const inTree = lineageNames(data.lineage);
  const branches = data.relatedLinks.filter((item) => item.name !== family.name && !inTree.has(item.name));
  // Место каждой фамилии схемы (family_details.home_villages / region) — по slug.
  const places = useMemo(() => {
    const slugById = new Map(catalog.data.allFamilies.map((item) => [item.id, item.slug]));
    return new Map<string, FamilyPlace>(
      catalog.data.details.flatMap((row) => {
        const slugOf = slugById.get(row.family_id);
        return slugOf ? [[slugOf, { home_villages: row.home_villages, region: row.region }] as const] : [];
      }),
    );
  }, [catalog.data]);
  const villages = collectVillages(catalog.data.allFamilies, catalog.data.details);
  // Родовые сёла: записи family_details (без скрытых) и сёла из таблиц с дворами по переписям 1863 и 1886.
  // Абзац ниже (abandonedData) нужен и блокам: ущелье села по «Потерянной Осетии» для фамилий с несколькими ущельями.
  const abandonedData = useQuery(abandonedQuery());
  const blocks = villageBlocks({
    homeVillages: details?.home_villages ?? [],
    region: details?.region,
    progenitor: details?.progenitor,
    sources: details?.home_village_sources,
    table: data.censusVillages ?? [],
    migrationSummaries: factsOf(data.bookFacts ?? [], "migration", family.id).map((fact) => fact.summary),
    gorgeHint: (name) => (abandonedData.data ? abandonedFor(abandonedData.data, name, null)?.gorge : undefined),
  });
  const hasVillages = blocks.origins.length + blocks.moved.length + blocks.named.length + blocks.census.length > 0;
  const modest = !cards.length && !data.lineage.root && !hasVillages;
  const choose = (value: SurnameTab) => onTab?.(value);
  const documents = cards.filter((card) => card.type === "document");
  const lead = cards[0];
  const leadKind = lead ? sourceKind(lead) : null;
  const empty = <p className="app-empty">Пока нет данных. Дополните историю</p>;
  /*
   * Раскладка по полноте (очередь владельца, п. 11): полная и средняя страница показывают только то, что есть;
   * скромная (нет ни карточек, ни родословной, ни сёл) не повторяет «пока нет данных» в каждом блоке:
   * остаётся анонс родословной с приглашением рассказать историю (правила, п. 3) и карта.
   */

  // Только точное совпадение названия фамилии по family_key; похожие написания не показываются.
  const monumentData = useQuery(monumentsQuery());
  // Покинутые сёла («Потерянная Осетия»): развалины — «покинуто», живое ещё село — «на грани вымирания».
  const abandonedState = (name: string, gorge: string): string => {
    if (!abandonedData.data) return "";
    const hit: AbandonedVillage | null = homePlaces(name, gorge || (details?.region ?? "")).map((place) => abandonedFor(abandonedData.data!, place.name, place.center)).find(Boolean) ?? null;
    return hit ? (hit.state === "ruins" ? "покинуто" : "на грани вымирания") : "";
  };
  // Факт «Переселения» с той же цитатой, что у родового села, второй раз не показывается.
  const flat = (text: string) => cleanQuote(text).toLowerCase().replace(/[^а-яёa-z]/g, "");
  const originQuotes = blocks.origins.concat(blocks.moved, blocks.named).map((step) => (step.quote ? flat(step.quote) : "")).filter(Boolean);
  const firstMigration = factsOf(data.bookFacts ?? [], "migration", family.id).filter((fact) => {
    const q = flat(fact.quote);
    return !originQuotes.some((o) => o.includes(q) || q.includes(o));
  });
  // Сёла из таблицы villages без координат («Урсдон (Дигорское ущелье)», «Фазикау (Зругское ущелье)»).
  const withoutPoint = new Set((data.censusVillages ?? []).filter((v) => v.lat == null).flatMap((v) => [v.qualifier ? `${v.name} (${v.qualifier})` : v.name]));
  const villageRow = (name: string, gorge: string, lines: string[], credits: Credit[], key: string, quote?: string, version?: boolean) => {
    const village = villageByName(villages, name, gorge);
    // Тёзка с ущельем в скобках без своей точки («Кора (Дигорское ущелье)»): покинутое село с тем же названием
    // относится к другому месту, а точки нет (правила, п. 6: «координаты уточняются»).
    const noPoint = !village && withoutPoint.has(name);
    const state = noPoint ? "" : abandonedState(name, gorge);
    if (noPoint) lines = ["координаты уточняются", ...lines];
    const copy = (
      <>
        <MapPin />
        <span className="list-copy">
          <strong>
            {name}
            {state && <span className="village-abandoned">{state}</span>}
            {version && <span className="village-version">версия</span>}
          </strong>
          {lines.filter(Boolean).map((line) => (
            <small key={line}>{line}</small>
          ))}
          {quote && <span className="village-quote">«{quote}»</span>}
          {credits.length > 0 && <small className="village-credit">{credits.map((credit) => credit.text).join("; ")}</small>}
        </span>
        {village && <ChevronRight />}
      </>
    );
    return village ? (
      <Link key={key} className="app-list-row" to="/village/$slug" params={{ slug: village.slug }}>
        {copy}
      </Link>
    ) : (
      <div key={key} className="app-list-row">
        {copy}
      </div>
    );
  };
  const stepRow = (step: VillageStep, prefix: string, withQuote = false) =>
    villageRow(step.name, step.gorge, [step.gorge, inCensus(step.census)], step.credits, `${prefix}-${step.name}`, withQuote ? step.quote : undefined, step.version);
  const monuments = monumentData.data ? monumentsOfFamily(monumentData.data, family, familiesByKey(catalog.data.allFamilies)) : [];
  const bookFacts = data.bookFacts ?? [];
  const bookMonuments = factsOf(bookFacts, "monument", family.id);
  const origins = originVersions(bookFacts, family.id);
  const kin = kinLinks(bookFacts, family.id, family.name);
  // «Известные люди»: только люди из книг (book_facts, person, published), один человек одной строкой.
  // Строка не шире цитаты; если от строки ничего не осталось (quote_only), показывается сама цитата.
  const people = notableRows(
    factsOf(bookFacts, "person", family.id)
      .filter((fact) => fact.person)
      .map((fact) => ({ id: fact.id, person: fact.person!, years: fact.years ?? null, about: fact.quote_only ? `«${cleanQuote(fact.quote)}»` : fact.summary, page: fact.printed_page ?? "", source_document_id: fact.source_document_id ?? "", book: factSource({ ...fact, printed_page: null }) })),
  );
  const pageSourceList = pageSources({
    facts: bookFacts,
    cards,
    lineage: data.lineage,
    related: data.relatedLinks,
    censusVillages: data.censusVillages ?? [],
    homeVillageSources: details?.home_village_sources,
    notable: [],
    notableBooks: NOTABLE_SOURCES,
    monuments,
  });

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: family.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Ссылка скопирована");
      }
    } catch {
      /* The visitor dismissed the share sheet. */
    }
  }

  const body = (
    <>
      {tab === "overview" && (
        <>
          <FamilySpellings groups={data.spellings ?? []} />
          <BookFactSection title="В списках фамилий" facts={factsOf(bookFacts, "list", family.id)} />
          {!modest && <section className="surname-section">
            <h2 className="section-title">О фамилии</h2>
            {lead ? (
              <>
                <p className="overview-summary">{lead.summary}</p>
                <p className="overview-attribution">
                  <span className="overview-kind">
                    {leadKind?.label}
                    {leadKind?.uncertain && " · не окончательный факт"}
                  </span>
                  <span>По источнику: {lead.source_title || "источник пока не указан"}</span>
                  <button type="button" className="overview-sources-link" onClick={() => choose("sources")}>
                    {cards.length > 1 ? `Все версии и источники (${cards.length})` : "Открыть источник"}
                    <ChevronRight aria-hidden="true" />
                  </button>
                </p>
              </>
            ) : (
              empty
            )}
          </section>}
          <OriginSection facts={origins} />
          <KinshipSection links={kin} />
          {/* Полная схема рода — только во вкладке «Родословная»; здесь анонс со ссылкой. */}
          <RodoslovnayaTeaser storyLabel={modest ? "Рассказать историю рода" : undefined} familyId={family.id} familyName={family.name} lineage={data.lineage} places={places} related={data.relatedLinks.map((item) => item.name)} onOpen={() => choose("tree")} />
          {(hasVillages || documents.length > 0 || cards.length > 0) && <div className="app-list overview-links">
            {hasVillages && <Button variant="ghost" className="app-list-row" onClick={() => choose("villages")}>
              <MapPin />
              <span className="list-copy">
                <strong>{blocks.origins.length ? "Родовое село" : "Селения рода"}</strong>
                <small>
                  {blocks.origins.length
                    ? blocks.origins.map((step) => [step.name, abandonedState(step.name, step.gorge), step.version ? "версия" : ""].filter(Boolean).join(", ")).join(blocks.chain && !blocks.origins.some((o) => o.version) ? " → " : " · ")
                    : [...blocks.moved, ...blocks.named].slice(0, 4).map((step) => step.name).concat(blocks.census.slice(0, 3).map((row) => `${row.name}, ${censusShort(row.census)}`)).join(" · ")}
                </small>
              </span>
              <ChevronRight />
            </Button>}
            {documents.length > 0 && <Button variant="ghost" className="app-list-row" onClick={() => choose("sources")}>
              <ScrollText />
              <span className="list-copy">
                <strong>Исторические упоминания</strong>
                <small>{documents[0]?.title}</small>
              </span>
              <ChevronRight />
            </Button>}
            {cards.length > 0 && <Button variant="ghost" className="app-list-row" onClick={() => choose("sources")}>
              <BookOpen />
              <span className="list-copy">
                <strong>Источники</strong>
              </span>
              <span className="count-badge">{cards.length}</span>
              <ChevronRight />
            </Button>}
          </div>}
          <FamilyMentions familyId={family.id} described={!modest} />
          {(monuments.length > 0 || bookMonuments.length > 0) && (
            <section className="surname-section family-monuments">
              <h2 className="section-title">Памятники рода</h2>
              {monuments.length > 0 && <><div className="app-list">
                {monuments.map((item) => (
                  <Link key={item.id} className="app-list-row" to="/" search={{ mode: "monuments", point: monumentPointId(item) }}>
                    <Landmark />
                    <span className="list-copy">
                      <strong>{item.name}</strong>
                      <small>
                        {MONUMENT_KIND_LABEL[item.kind]}
                        {item.gorge ? ` · ${item.gorge}` : ""}
                        {item.status ? ` · ${monumentStatus(item.status).toLowerCase()}` : ""}
                      </small>
                    </span>
                    <ChevronRight />
                  </Link>
                ))}
              </div>
              <p className="family-monuments-source">
                По данным{" "}
                <a href="https://lostosetia.ru/" target="_blank" rel="noreferrer">
                  «Потерянной Осетии»
                </a>
              </p></>}
              {bookMonuments.length > 0 && <BookFactList facts={bookMonuments} />}
            </section>
          )}
          <BookFactSection title="Переселения" facts={factsOf(bookFacts, "migration", family.id)} />
          <BookFactSection title="События" facts={factsOf(bookFacts, "event", family.id)} />
          <BookFactSection title="Места рода" facts={factsOf(bookFacts, "village", family.id)} />
          <NotablePeople rows={people} />
          <section className="surname-section">
            <h2 className="section-title">{family.name} на карте</h2>
            <NearViewport className="surname-map">
              <WorldMap
                points={cities.flatMap((city) =>
                  city.latitude == null || city.longitude == null
                    ? []
                    : [{ id: city.id, family: family.name, slug: family.slug, country: city.country, city: city.city, latitude: city.latitude, longitude: city.longitude, count: city.count }],
                )}
                selected={selected}
                onSelect={(point) => setSelected(point.id)}
              />
            </NearViewport>
            <div className="location-list">
              {cities.map((point) => (
                <div className="location-row" key={`${point.country}|${point.city}`}>
                  <MapPin />
                  <span>
                    {point.country}
                    {point.city ? ` · ${point.city}` : ""}
                  </span>
                  <strong className="count-badge">{point.count}</strong>
                </div>
              ))}
              {!cities.length && empty}
            </div>
            <Button variant="terra" className="surname-add-point" onClick={() => setAddPoint(true)}>
              <Plus />
              Добавить свою точку
            </Button>
          </section>
        </>
      )}
      {tab === "tree" && <RodoslovnayaTab familyId={family.id} familySlug={family.slug} familyName={family.name} progenitor={details?.progenitor} lineage={data.lineage} places={places} related={branches} />}
      {tab === "villages" && (
        <div className="surname-villages">
          {blocks.origins.length > 0 && (
            <section className="surname-section village-block village-block-origin">
              <h2 className="section-title">{blocks.origins.length > 1 && !blocks.chain ? "Родовое село: версии источников" : "Родовое село"}</h2>
              {blocks.chain && (
                <p className="village-chain">
                  {blocks.origins.filter((step) => !step.version).map((step) => step.name).join(" → ")}
                  <small>по преданию, в порядке переселения</small>
                </p>
              )}
              <div className="app-list">{blocks.origins.map((step) => stepRow(step, "origin", true))}</div>
            </section>
          )}
          {(blocks.moved.length > 0 || firstMigration.length > 0) && (
            <section className="surname-section village-block">
              <h2 className="section-title">Переселения</h2>
              {blocks.moved.length > 0 && <div className="app-list">{blocks.moved.map((step) => stepRow(step, "moved", true))}</div>}
              {firstMigration.length > 0 && <BookFactList facts={firstMigration} />}
            </section>
          )}
          {blocks.named.length > 0 && (
            <section className="surname-section village-block">
              <h2 className="section-title">Где ещё жил род</h2>
              <div className="app-list">{blocks.named.map((step) => stepRow(step, "named", true))}</div>
            </section>
          )}
          {blocks.census.length > 0 && (
            <section className="surname-section village-block">
              <h2 className="section-title">По переписям 1863 и 1886 годов</h2>
              <div className="app-list">{blocks.census.map((row) => villageRow(row.name, "", censusLines(row.census), row.credits ?? [], `census-${row.name}`))}</div>
              <p className="surname-note">Число дворов по посемейным спискам 1886 года и именному списку 1863 года; имён людей из переписей на сайте нет.</p>
            </section>
          )}
          {!hasVillages && <section className="surname-section">{empty}</section>}
        </div>
      )}
      {tab === "sources" && (
        <section className="surname-section" id="surname-sources">
          <h2 className="section-title">Что рассказывают источники</h2>
          {pageSourceList.length > 0 && (
            <div className="page-sources">
              <h3>Все источники страницы</h3>
              <ul>
                {pageSourceList.map((group) => (
                  <li key={group.key}>
                    {group.url ? (
                      <a href={group.url} target="_blank" rel="noopener noreferrer nofollow">
                        {group.label}
                      </a>
                    ) : (
                      <span>{group.label}</span>
                    )}
                    {group.detail && <small>: {group.detail}</small>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {cards.length ? (
            <div className="surname-grid">
              {cards.map((card) => (
                <SourceCard key={card.id} card={card} />
              ))}
            </div>
          ) : histories.length ? (
            <div>
              {histories.map((history) => (
                <article key={history.id} className="surname-source source-document">
                  <h3>{history.title}</h3>
                  <p>{history.body}</p>
                  {history.family_history_sources.map(
                    (citation) =>
                      citation.history_sources && (
                        <div key={citation.id} className="surname-citation">
                          {citation.history_sources.title}
                          {citation.pages && ` · ${citation.pages}`}
                          {citation.history_sources.url && (
                            <a href={citation.history_sources.url} target="_blank" rel="noopener noreferrer nofollow">
                              Открыть источник
                            </a>
                          )}
                        </div>
                      ),
                  )}
                </article>
              ))}
            </div>
          ) : pageSourceList.length ? null : (
            empty
          )}
        </section>
      )}
      <Dialog open={addPoint} onOpenChange={setAddPoint}>
        <DialogContent className="point-dialog">
          <DialogHeader>
            <DialogTitle>Своя отметка: {family.name}</DialogTitle>
          </DialogHeader>
          <AddPoint family={family.name} />
        </DialogContent>
      </Dialog>
      <div className="surname-actions">
        {/* Скромная страница: одна кнопка «Рассказать историю рода» в анонсе родословной (решение владельца 8.12.2026, п. 11). */}
        {!modest && <StorySubmission familyId={family.id} kind="share" />}
        {!modest && <StorySubmission familyId={family.id} kind="correction" />}
      </div>
    </>
  );
  if (embedded) return <div className="surname-embedded">{body}</div>;

  return (
    <main className="page-main surname-page app-content">
      <LandscapeHero title={family.name} subtitle="Осетинская фамилия (ирон)">
        <div className="hero-tools">
          <Button asChild variant="ghost" size="icon" aria-label="Назад к каталогу">
            <Link to="/catalog">
              <ArrowLeft />
            </Link>
          </Button>
          <div className="hero-right-tools">
            <Button variant="ghost" size="icon" aria-label="Поделиться фамилией" onClick={() => void share()}>
              <Share2 />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Ещё действия">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => choose("sources")}>Источники</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void share()}>Поделиться ссылкой</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <BookmarkButton kind="surname" slug={family.slug} title={family.name} />
      </LandscapeHero>
      <SurnameTabs tab={tab} onTab={choose} />
      {body}
    </main>
  );
}

/**
 * Полоса вкладок фамилии: на странице фамилии и в кабинете «Мой род» одна и та же, видна сразу под шапкой
 * (задание 28.12.2026). Без ?tab= в адресе активна «Обзор».
 */
export function SurnameTabs({ tab, onTab }: { tab: SurnameTab; onTab: (tab: SurnameTab) => void }) {
  return (
    <div className="pill-tabs surname-tabs" role="tablist" aria-label="Разделы фамилии">
      {(
        [
          { id: "overview", label: "Обзор", icon: BookOpen },
          { id: "tree", label: "Родословная", icon: GitBranch },
          { id: "villages", label: "Селения", icon: MapPin },
          { id: "sources", label: "Источники", icon: Layers },
        ] as const
      ).map((item) => (
        <Button
          key={item.id}
          role="tab"
          aria-selected={tab === item.id}
          variant={tab === item.id ? "default" : "outline"}
          onClick={() => onTab(item.id)}
        >
          <item.icon />
          {item.label}
        </Button>
      ))}
    </div>
  );
}

/**
 * Карта фамилии внизу «Обзора»: библиотека карты, плитки и шрифты (около 1,5 МБ на телефоне) грузятся,
 * только когда блок подходит к экрану (задание 9.12, п. 5). До этого блок держит свою высоту.
 */
function NearViewport({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "400px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [near]);
  return (
    <div ref={ref} className={className}>
      {near ? children : null}
    </div>
  );
}
