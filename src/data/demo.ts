/** Page title with the site name once: «Суановы · Иронкарта»; a title that already starts with the name stays as is. */
export function pageTitle(title: string) {
  return title.startsWith("Иронкарта") ? title : `${title} · Иронкарта`;
}
/** Адрес сайта для превью ссылок и canonical: соцсети берут картинку только по полному адресу. */
export const SITE_ORIGIN = "https://www.ossetia.live";

export type PageHeadOptions = {
  /** Путь страницы без ?tab: canonical, один адрес для поисковиков. */
  path?: string;
  /** Путь картинки превью (/og/...). Без неё общая картинка «Иронкарта». */
  image?: string;
};

export function pageHead(title: string, description: string, options: PageHeadOptions = {}) {
  const full = pageTitle(title);
  const image = `${SITE_ORIGIN}${options.image ?? "/og/page/obshchaya.jpg"}`;
  const meta: Record<string, string>[] = [
    { title: full },
    { name: "description", content: description },
    { property: "og:title", content: full },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Иронкарта" },
    { property: "og:locale", content: "ru_RU" },
    { property: "og:image", content: image },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: full },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: image },
  ];
  if (options.path) meta.push({ property: "og:url", content: `${SITE_ORIGIN}${options.path}` });
  return {
    meta,
    links: options.path ? [{ rel: "canonical", href: `${SITE_ORIGIN}${options.path}` }] : [],
  };
}
