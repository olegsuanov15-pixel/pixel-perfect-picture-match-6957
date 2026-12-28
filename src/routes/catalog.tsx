import { useMemo, useRef, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Search, ChevronRight, ArrowDownWideNarrow } from "lucide-react";
import { getDirectory } from "@/lib/catalog.functions";
import { DataError, DataNotFound } from "@/components/ironkarta/data-boundaries";
import { LandscapeHero } from "@/components/ironkarta/landscape-hero";
import { Ornament } from "@/components/ironkarta/site-shell";
import { pageHead } from "@/data/demo";
import { filterDirectory } from "@/lib/catalog-directory";
import { marksLabel } from "@/lib/family-normalization";
import { NO_DATA } from "@/lib/catalog-line";
const directory = queryOptions({
  queryKey: ["catalog", "directory"],
  queryFn: () => getDirectory(),
  staleTime: 60_000,
});
const batch = 50;
export const Route = createFileRoute("/catalog")({
  validateSearch: (s: Record<string, unknown>): { q?: string; sort?: "alphabet" | "count" } => ({
    q: typeof s["q"] === "string" ? s["q"] : "",
    sort: s["sort"] === "count" ? "count" : "alphabet",
  }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(directory);
  },
  head: () =>
    pageHead(
      "Каталог фамилий",
      "Осетинские фамилии, родовые сёла и одобренные отметки участников.",
    ),
  component: Catalog,
  errorComponent: DataError,
  notFoundComponent: DataNotFound,
});
function Catalog() {
  const { data } = useSuspenseQuery(directory);
  const { q = "", sort = "alphabet" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const rows = useMemo(() => filterDirectory(data, q, sort), [data, q, sort]);
  const [limit, setLimit] = useState(batch);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => setLimit(batch), [q, sort]);
  useEffect(() => {
    const button = more.current;
    if (!button || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setLimit((n) => n + batch);
      },
      { rootMargin: "500px" },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [limit, rows]);
  return (
    <main className="page-main app-content">
      <LandscapeHero title="Каталог фамилий" subtitle="Родовые корни и свои на карте" />
      <div className="catalog-tools">
        <label className="app-search">
          <Search />
          <input
            aria-label="Поиск фамилии"
            placeholder="Поиск фамилии"
            value={q}
            onChange={(e) => void navigate({ search: { q: e.target.value, sort }, replace: true })}
          />
        </label>
        <label className="sort-control">
          <ArrowDownWideNarrow size={18} />
          <select
            aria-label="Сортировка"
            value={sort}
            onChange={(e) =>
              void navigate({
                search: { q, sort: e.target.value === "count" ? "count" : "alphabet" },
              })
            }
          >
            <option value="alphabet">По алфавиту</option>
            <option value="count">По числу отметок</option>
          </select>
        </label>
      </div>
      <div className="app-list">
        {rows.slice(0, limit).map(([name, slug, , line, count]) => (
          <Link key={slug} to="/surname/$slug" params={{ slug }} className="app-list-row">
            <span className="list-emblem">
              <Ornament />
            </span>
            <span className="list-copy">
              <strong>{name}</strong>
              <small>{line}</small>
              <span>{marksLabel(count)}</span>
            </span>
            <ChevronRight />
          </Link>
        ))}
      </div>
      {limit < rows.length && (
        <button
          type="button"
          ref={more}
          className="app-list-row"
          onClick={() => setLimit((n) => n + batch)}
        >
          Показать ещё
        </button>
      )}
      {!rows.length && <p className="app-empty">{NO_DATA}</p>}
    </main>
  );
}
