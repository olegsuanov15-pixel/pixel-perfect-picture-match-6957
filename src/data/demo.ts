/** Page title with the site name once: «Суановы — Иронкарта»; a title that already starts with the name stays as is. */
export function pageTitle(title: string) {
  return title.startsWith("Иронкарта") ? title : `${title} — Иронкарта`;
}
export function pageHead(title: string, description: string) {
  const full = pageTitle(title);
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
