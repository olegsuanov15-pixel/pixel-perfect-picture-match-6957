import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { typoMatches } from "@/lib/fuzzy-search";
import { ArrowRight } from "lucide-react";
import { catalogQuery } from "@/lib/catalog-query";
import { DataError, DataNotFound } from "@/components/ironkarta/data-boundaries";
import { SurnameSearch } from "@/components/ironkarta/surname-search";
import { pageHead } from "@/data/demo";
export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search["q"] === "string" ? { q: search["q"] } : {},
  loaderDeps: ({ search }) => ({ q: (search.q ?? "").slice(0, 150) }),
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(catalogQuery(deps.q, "search"));
  },
  head: () =>
    pageHead(
      "Поиск фамилии",
      "Найдите фамилию в каталоге Иронкарты и откройте историю по источникам и одобренные отметки участников.",
    ),
  component: SearchPage,
  errorComponent: DataError,
  notFoundComponent: DataNotFound,
});
function SearchPage() {
  const { q = "" } = Route.useSearch();
  const safeQ = q.slice(0, 150);
  const { data } = useSuspenseQuery(catalogQuery(safeQ, "search"));
  // Ничего не нашлось: похожие по написанию из всего каталога («Суаноы» → Суановы).
  const names = useQuery({ ...catalogQuery("", "names"), enabled: Boolean(safeQ) && !data.families.length });
  const similar = names.data ? typoMatches(safeQ, names.data.allFamilies, (f) => [f.name, ...f.aliases], 5) : [];
  return (
    <main className="page-main">
      <section className="intro">
        <div className="eyebrow">Каталог фамилий</div>
        <h1>Результаты поиска</h1>
        <p>
          {safeQ
            ? `По запросу «${safeQ}» найдено: ${data.families.length}`
            : "Все фамилии в каталоге"}
        </p>
      </section>
      <div className="max-w-xl">
        <SurnameSearch key={safeQ} initial={safeQ} />
      </div>
      <section className="family-results">
        {data.families.map((f) => (
          <Link key={f.id} to="/surname/$slug" params={{ slug: f.name.toLocaleLowerCase("ru") }} className="family-entry">
            <h2>{f.name}</h2>
            <p>История по источникам и отметки участников</p>
            <span className="text-link">
              Открыть фамилию <ArrowRight size={14} />
            </span>
          </Link>
        ))}
      </section>
      {!data.families.length && (
        <div className="family-description">
          <h2 className="section-title">Ничего не найдено</h2>
          {similar.length > 0 ? (
            <p>
              Возможно, вы искали:{" "}
              {similar.map((f, i) => (
                <span key={f.id}>
                  {i > 0 && ", "}
                  <Link to="/surname/$slug" params={{ slug: f.name.toLocaleLowerCase("ru") }} className="text-link">
                    {f.name}
                  </Link>
                </span>
              ))}
            </p>
          ) : (
            <p>Попробуйте другую фамилию или её часть.</p>
          )}
        </div>
      )}
    </main>
  );
}
