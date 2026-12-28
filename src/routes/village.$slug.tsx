import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { catalogQuery } from "@/lib/catalog-query";
import { collectVillages, findVillage, movedVillage } from "@/lib/villages";
import { pageHead } from "@/data/demo";
import { VillagePage, type VillageTab } from "@/components/ironkarta/village-page";
import { DataError } from "@/components/ironkarta/data-boundaries";

export const Route = createFileRoute("/village/$slug")({
  validateSearch: (search: Record<string, unknown>): { tab?: VillageTab } => ({
    tab:
      search["tab"] === "history" || search["tab"] === "families" || search["tab"] === "photos" || search["tab"] === "sources"
        ? search["tab"]
        : "overview",
  }),
  loader: async ({ context, params, location }) => {
    const data = await context.queryClient.ensureQueryData(catalogQuery("", "village"));
    const villages = collectVillages(data.allFamilies, data.details);
    const village = findVillage(villages, params.slug);
    if (!village) {
      // Старый адрес из текста записи («тли-мамисонское-ущелье-где-жили-суановы»): 301 на адрес по названию.
      const moved = movedVillage(villages, params.slug);
      if (moved) throw redirect({ to: "/village/$slug", params: { slug: moved.slug }, search: location.search as never, statusCode: 301 });
      throw notFound();
    }
    return { title: village.title, region: village.region, slug: village.slug };
  },
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.title ?? "Селение",
      loaderData?.region
        ? `${loaderData.title}, ${loaderData.region}. Фамилии, источники и место на карте Иронкарты.`
        : "Селение на карте Иронкарты: фамилии и опубликованные источники.",
      loaderData
        ? { path: `/village/${encodeURIComponent(loaderData.slug)}`, image: `/og/village/${encodeURIComponent(loaderData.slug)}.jpg` }
        : {},
    ),
  component: VillageRoute,
  errorComponent: DataError,
  notFoundComponent: VillageMissing,
});

function VillageMissing() {
  return (
    <main className="page-main prose-page">
      <h1>Селение не найдено</h1>
      <p>Этого селения пока нет среди родовых сёл каталога.</p>
    </main>
  );
}

function VillageRoute() {
  const { slug } = Route.useParams();
  const { tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(catalogQuery("", "village"));
  const villages = collectVillages(data.allFamilies, data.details);
  const village = findVillage(villages, slug);
  if (!village) return <VillageMissing />;
  return (
    <VillagePage
      village={village}
      villages={villages}
      cards={data.cards}
      tab={tab}
      onTab={(next) => void navigate({ search: { tab: next } })}
    />
  );
}
