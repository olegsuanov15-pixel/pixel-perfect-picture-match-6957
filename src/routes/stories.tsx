import { plural } from "@/lib/family-normalization";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { catalogQuery } from "@/lib/catalog-query";
import { DataError, DataNotFound } from "@/components/ironkarta/data-boundaries";
import { LandscapeHero } from "@/components/ironkarta/landscape-hero";
import { StorySubmission } from "@/components/ironkarta/story-submission";
import { pageHead } from "@/data/demo";
import { Button } from "@/components/ui/button";
import { Panorama } from "@/components/ironkarta/panorama";

type StoryTab = "feed" | "families" | "archive";

const materialsLabel = (n: number) =>
  `${n} ${plural(n, "опубликованный материал", "опубликованных материала", "опубликованных материалов")}`;

export const Route = createFileRoute("/stories")({
  validateSearch: (search: Record<string, unknown>): { tab?: StoryTab } => ({
    tab: search["tab"] === "families" || search["tab"] === "archive" ? search["tab"] : "feed",
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery("", "stories")),
  head: () => pageHead("Истории фамилий", "Опубликованные предания и документы об осетинских фамилиях.", { path: "/stories", image: "/og/page/istorii.jpg" }),
  component: Stories,
  errorComponent: DataError,
  notFoundComponent: DataNotFound,
});

function Stories() {
  const { data } = useSuspenseQuery(catalogQuery("", "stories"));
  const { tab = "feed" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [familyId, setFamilyId] = useState("");
  const families = data.allFamilies.filter((family) => data.cards.some((card) => card.family_id === family.id));
  const cards = data.cards
    .filter((card) => tab !== "archive" || card.type === "document")
    .map((card) => ({ ...card, family: data.allFamilies.find((family) => family.id === card.family_id) }))
    .filter((card) => card.family);
  const tabs = [
    { id: "feed", label: "Лента" },
    { id: "families", label: "Истории" },
    { id: "archive", label: "Архив" },
  ] as const;

  return (
    <main className="page-main app-content">
      <LandscapeHero title="История фамилий" subtitle="Память о родовых корнях" />
      <div className="pill-tabs surname-tabs" role="tablist" aria-label="Разделы истории">
        {tabs.map((item) => (
          <Button key={item.id} role="tab" aria-selected={tab === item.id} variant={tab === item.id ? "default" : "outline"} onClick={() => void navigate({ search: { tab: item.id } })}>
            {item.label}
          </Button>
        ))}
      </div>
      <section className="story-submit">
        <label className="field">
          <span>Добавить материал</span>
          <select aria-label="Фамилия для материала" value={familyId} onChange={(event) => setFamilyId(event.target.value)}>
            <option value="">Выберите фамилию</option>
            {data.allFamilies.map((family) => (
              <option key={family.id} value={family.id}>
                {family.name}
              </option>
            ))}
          </select>
        </label>
        {familyId && <StorySubmission familyId={familyId} kind="share" />}
        <p className="text-sm text-muted-foreground">Текст не публикуется сам: его смотрит редактор и при необходимости делает карточку источника.</p>
      </section>
      {tab === "families" ? (
        <div className="story-grid">
          {families.map((family) => (
            <Link key={family.id} to="/surname/$slug" params={{ slug: family.slug }} className="story-cover">
              <div>
                <Panorama alt="Горы, река и осетинская башня, акварель" />
                <span>История фамилии</span>
              </div>
              <section>
                <h2>
                  {family.name}
                  <ChevronRight />
                </h2>
                <p>{data.cards.find((card) => card.family_id === family.id)?.summary.split(/(?<=[.!?])\s/)[0]}</p>
                <small>{materialsLabel(data.cards.filter((card) => card.family_id === family.id).length)}</small>
              </section>
            </Link>
          ))}
          {!families.length && <p className="app-empty">Пока нет данных. Дополните историю</p>}
        </div>
      ) : (
        <div className="story-feed">
          {cards.map((card) => (
            <article key={card.id} className="story-post">
              <p className="story-kicker">{card.family?.name}</p>
              <h2>
                <Link to="/surname/$slug" params={{ slug: card.family?.slug ?? "" }}>
                  {card.title}
                </Link>
              </h2>
              <p>{card.summary}</p>
              {card.source_title && <small>Источник: {card.source_title}</small>}
            </article>
          ))}
          {!cards.length && <p className="app-empty">Пока нет данных. Дополните историю</p>}
        </div>
      )}
    </main>
  );
}
