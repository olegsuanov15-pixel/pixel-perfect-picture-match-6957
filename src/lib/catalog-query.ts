import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { getCatalog, getFamily, type CatalogScope } from "./catalog.functions";
export const catalogQuery = (q = "", scope: CatalogScope = "map") =>
  queryOptions({
    queryKey: ["catalog", scope, q],
    queryFn: () => getCatalog({ data: { q, scope } }),
    staleTime: 60_000,
  });
export const familyQuery = (slug: string) =>
  queryOptions({
    queryKey: ["family", slug],
    queryFn: async () => {
      const family = await getFamily({ data: { slug } });
      if (!family) throw notFound();
      // Адрес с написанием, которое есть у нескольких фамилий: страница выбора (DataNotFound с вариантами).
      if ("choices" in family) throw notFound({ data: { choices: family.choices } });
      return family;
    },
  });
