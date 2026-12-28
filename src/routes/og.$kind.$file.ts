import { createFileRoute } from "@tanstack/react-router";
import type { OgKind } from "@/lib/og-cards";

/**
 * Картинка превью ссылки: /og/surname/<slug>.jpg, /og/village/<slug>.jpg, /og/page/<имя>.jpg.
 * Название берётся из базы по адресу страницы. Нет такой страницы: 404. Ответ держит край Vercel
 * (src/lib/public-cache.ts), поэтому картинка рисуется заново не чаще раза в несколько минут.
 */
export const Route = createFileRoute("/og/$kind/$file")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const kind = params.kind as OgKind;
        const slug = decodeURIComponent(params.file.replace(/\.jpg$/i, ""));
        if (!params.file.toLowerCase().endsWith(".jpg") || !["surname", "village", "page"].includes(kind)) {
          return new Response("Нет такой картинки", { status: 404 });
        }
        const { ogCardFor } = await import("@/lib/og-cards");
        const card = await ogCardFor(kind, slug);
        if (!card) return new Response("Нет такой картинки", { status: 404 });
        const { renderOgJpeg } = await import("@/lib/og-image.server");
        const png = await renderOgJpeg(card);
        return new Response(png as BodyInit, { headers: { "content-type": "image/jpeg" } });
      },
    },
  },
});
