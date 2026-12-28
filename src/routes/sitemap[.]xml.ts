import { createFileRoute } from "@tanstack/react-router";
import { SITE_ORIGIN } from "@/data/demo";

/** Карта сайта для поисковиков: общие страницы, все фамилии каталога и все сёла. Края Vercel держит её как страницу. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const [{ loadDetails, loadFamilies }, { shapeCatalog }, { collectVillages }] = await Promise.all([
          import("@/lib/catalog-snapshot"),
          import("@/lib/catalog.functions"),
          import("@/lib/villages"),
        ]);
        const [families, details] = await Promise.all([loadFamilies(), loadDetails()]);
        const data = shapeCatalog("village", "", { families, details, cards: [], cityRows: [], markCounts: [], participantCount: 0, participantCounts: [] });
        const villages = collectVillages(data.allFamilies, data.details);
        const paths = [
          "/",
          "/catalog",
          "/stories",
          "/about",
          "/privacy",
          ...data.allFamilies.map((family) => `/surname/${encodeURIComponent(family.slug)}`),
          ...villages.map((village) => `/village/${encodeURIComponent(village.slug)}`),
        ];
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(paths)]
          .map((path) => `<url><loc>${SITE_ORIGIN}${path.replace(/&/g, "&amp;")}</loc></url>`)
          .join("\n")}\n</urlset>\n`;
        return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
      },
    },
  },
});
