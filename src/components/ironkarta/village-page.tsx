import { villageHero } from "@/data/village-heroes";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, Camera, ChevronRight, ExternalLink, Landmark, Layers, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LandscapeHero } from "./landscape-hero";
import { BookmarkButton } from "./bookmark-button";
import { SourceCard } from "./source-card";
import { WorldMap, type MapPoint } from "./world-map";
import { placeFocus, villageCenter } from "@/data/village-places";
import type { VillageRecord } from "@/lib/villages";
import { MONUMENT_KIND_LABEL, monumentsQuery, monumentUrl, villageMonumentGroups } from "@/lib/monuments";
import { getVillageFacts } from "@/lib/catalog.functions";
import { factsOf, villageFacts } from "@/lib/book-facts";
import { placeKey } from "@/lib/villages";
import { BookFactList, BookFactSection } from "./book-facts";

export type VillageTab = "overview" | "history" | "families" | "photos" | "sources";

type Card = {
  id: string;
  family_id: string;
  title: string;
  summary: string;
  type: string;
  source_title: string;
  source_url: string;
};

export function VillagePage({
  village,
  villages,
  cards,
  tab,
  onTab,
}: {
  village: VillageRecord;
  villages: VillageRecord[];
  cards: Card[];
  tab: VillageTab;
  onTab: (tab: VillageTab) => void;
}) {
  const familyIds = new Set(village.families.map((family) => family.id));
  const ownCards = cards.filter((card) => familyIds.has(card.family_id));
  const about = ownCards.find((card) => card.type === "village");
  const history = ownCards.filter((card) => card.type === "legend" || card.type === "version");
  const sources = ownCards.filter((card) => card.source_title || card.type === "document");
  const place = villageCenter(village.name, village.region);
  // Памятники и места из книг (Тменов, Цагаева, сверены со сканом): фамилии этого села, название села из цитаты.
  const familyList = village.families.map((family) => family.id).sort();
  const factsData = useQuery({
    queryKey: ["village-facts", familyList.join(",")],
    queryFn: () => getVillageFacts({ data: { familyIds: familyList.slice(0, 300) } }),
    enabled: familyList.length > 0,
  });
  const ownFacts = villageFacts(factsData.data ?? [], familyIds, placeKey, village.name, village.title);
  const factMonuments = factsOf(ownFacts, "monument");
  const monumentGroups = villageMonumentGroups(useQuery(monumentsQuery()).data ?? [], village.name, village.region);
  const point: MapPoint | null = place
    ? {
        id: village.slug,
        family: village.name,
        slug: village.slug,
        country: village.region || "Осетия",
        city: village.name,
        latitude: place.latitude,
        longitude: place.longitude,
      }
    : null;
  const similar = villages
    .filter((item) => item.slug !== village.slug && item.region && item.region === village.region)
    .slice(0, 3);
  const empty = <p className="app-empty">Пока нет данных. Дополните историю</p>;
  const tabs = [
    { id: "overview", label: "Обзор", icon: BookOpen },
    { id: "history", label: "История", icon: BookOpen },
    { id: "families", label: "Фамилии", icon: Users },
    { id: "photos", label: "Фото", icon: Camera },
    { id: "sources", label: "Источники", icon: Layers },
  ] as const;

  return (
    <main className="page-main surname-page app-content">
      <LandscapeHero image={villageHero(village, villages)} title={village.title} subtitle={[village.region, "Северная Осетия"].filter(Boolean).join(" · ")}>
        <div className="hero-tools">
          <Button asChild variant="ghost" size="icon" aria-label="Назад к карте">
            <Link to="/" search={{ mode: "settlements" }}>
              <ArrowLeft />
            </Link>
          </Button>
        </div>
        <BookmarkButton kind="village" slug={village.slug} title={village.title} />
      </LandscapeHero>
      <div className="pill-tabs surname-tabs" role="tablist" aria-label="Разделы селения">
        {tabs.map((item) => (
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
      {tab === "overview" && (
        <>
          <section className="surname-section">
            <h2 className="section-title">О селении</h2>
            {about ? <p className="overview-summary">{about.summary}</p> : empty}
          </section>
          <div className="app-list overview-links">
            <Button variant="ghost" className="app-list-row" onClick={() => onTab("history")}>
              <BookOpen />
              <span className="list-copy">
                <strong>История селения</strong>
                <small>{history[0]?.title || "Опубликованные предания и версии"}</small>
              </span>
              <ChevronRight />
            </Button>
            <Button variant="ghost" className="app-list-row" onClick={() => onTab("families")}>
              <Users />
              <span className="list-copy">
                <strong>Фамилии</strong>
                <small>{village.families.map((family) => family.name).join(", ") || "Пока нет данных"}</small>
              </span>
              <span className="count-badge">{village.families.length}</span>
              <ChevronRight />
            </Button>
            <Button variant="ghost" className="app-list-row" onClick={() => onTab("photos")}>
              <Camera />
              <span className="list-copy">
                <strong>Фотографии</strong>
                <small>Архив снимков ещё не подключён</small>
              </span>
              <ChevronRight />
            </Button>
            <Button variant="ghost" className="app-list-row" onClick={() => onTab("sources")}>
              <Layers />
              <span className="list-copy">
                <strong>Источники</strong>
              </span>
              <span className="count-badge">{sources.length}</span>
              <ChevronRight />
            </Button>
          </div>
          {(monumentGroups.length > 0 || factMonuments.length > 0) && (
            <section className="surname-section">
              <h2 className="section-title">Памятники селения</h2>
              {monumentGroups.map((group) => (
                <div key={group.name} className="village-monuments">
                  {monumentGroups.length > 1 && <h3 className="village-monuments-title">{group.name}</h3>}
                  <div className="app-list">
                    {group.monuments.map((monument) => (
                      <a key={monument.id} className="app-list-row" href={monumentUrl(monument)} target="_blank" rel="noreferrer">
                        <Landmark />
                        <span className="list-copy">
                          <strong>{monument.name}</strong>
                          <small>{MONUMENT_KIND_LABEL[monument.kind]} · смотреть на «Потерянной Осетии»</small>
                        </span>
                        <ExternalLink />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
              {monumentGroups.length > 0 && <p className="village-monuments-note">В пределах 1 км от точки селения, по данным «Потерянной Осетии»</p>}
              {factMonuments.length > 0 && <BookFactList facts={factMonuments} />}
            </section>
          )}
          <BookFactSection title="Места" facts={factsOf(ownFacts, "village")} />
          {point && place && (
            <section className="surname-section">
              <h2 className="section-title">{village.name} на карте</h2>
              <div className="surname-map">
                <WorldMap points={[point]} selected={point.id} showPopup={false} focus={placeFocus(place.latitude, place.longitude)} />
              </div>
            </section>
          )}
          {similar.length > 0 && (
            <section className="surname-section">
              <h2 className="section-title">Похожие селения</h2>
              <div className="similar-villages">
                {similar.map((item) => (
                  <Link key={item.slug} to="/village/$slug" params={{ slug: item.slug }} className="similar-village">
                    <MapPin />
                    <strong>{item.name}</strong>
                    <small>{item.region}</small>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {tab === "history" && (
        <section className="surname-section">
          <h2 className="section-title">История селения</h2>
          {history.length ? (
            <div className="surname-grid">
              {history.map((card) => (
                <SourceCard key={card.id} card={card} />
              ))}
            </div>
          ) : (
            empty
          )}
        </section>
      )}
      {tab === "families" && (
        <section className="surname-section">
          <h2 className="section-title">Фамилии селения</h2>
          <div className="app-list">
            {village.families.map((family) => (
              <Link key={family.id} className="app-list-row" to="/surname/$slug" params={{ slug: family.slug }}>
                <span className="list-copy">
                  <strong>{family.name}</strong>
                  <small>{village.name}</small>
                </span>
                <ChevronRight />
              </Link>
            ))}
          </div>
          {!village.families.length && empty}
        </section>
      )}
      {tab === "photos" && (
        <section className="surname-section">
          <h2 className="section-title">Фотографии</h2>
          <p className="app-empty">Отдельный фотоархив селения ещё не подключён. На странице стоит общий вид Кавказа.</p>
        </section>
      )}
      {tab === "sources" && (
        <section className="surname-section">
          <h2 className="section-title">Источники</h2>
          {sources.length ? (
            <div className="surname-grid">
              {sources.map((card) => (
                <SourceCard key={card.id} card={card} />
              ))}
            </div>
          ) : (
            empty
          )}
        </section>
      )}
    </main>
  );
}
