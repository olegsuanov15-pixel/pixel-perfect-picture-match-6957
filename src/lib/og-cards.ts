/** Надписи картинок превью по адресу страницы (src/routes/og.$kind.$file.ts). */
import type { OgCard } from "./og-text";

export type OgKind = "surname" | "village" | "page";

/** Страницы сайта со своей картинкой: название и строка под ним. */
export const PAGE_CARDS: Record<string, OgCard> = {
  obshchaya: { title: "Иронкарта", subtitle: "Цифровая карта Осетии: фамилии, сёла и свои по всему миру" },
  glavnaya: { title: "Цифровая карта Осетии", subtitle: "Найдите свою фамилию, родовое село и своих по всему миру" },
  katalog: { title: "Каталог фамилий", subtitle: "Осетинские фамилии, родовые сёла и источники" },
  istorii: { title: "Истории фамилий", subtitle: "Предания и документы из книг и архивов" },
  "o-proekte": { title: "О проекте", subtitle: "Карта осетинских фамилий: из Осетии, с любовью" },
};

export async function ogCardFor(kind: OgKind, slug: string): Promise<OgCard | null> {
  if (kind === "page") return PAGE_CARDS[slug] ?? null;
  const { loadDetails, loadFamilies } = await import("./catalog-snapshot");
  if (kind === "surname") {
    const key = slug.toLocaleLowerCase("ru");
    const family = (await loadFamilies()).find((f) => f.slug === key || f.name.toLocaleLowerCase("ru") === key);
    return family ? { title: family.name, subtitle: "Фамилия на карте: родовые сёла, источники и где живут свои" } : null;
  }
  const [{ shapeCatalog }, { collectVillages, findVillage }, { heroVillageId, HERO_FILES }] = await Promise.all([
    import("./catalog.functions"),
    import("./villages"),
    import("@/data/village-heroes"),
  ]);
  const [families, details] = await Promise.all([loadFamilies(), loadDetails()]);
  const data = shapeCatalog("village", "", { families, details, cards: [], cityRows: [], markCounts: [], participantCount: 0, participantCounts: [] });
  const villages = collectVillages(data.allFamilies, data.details);
  const village = findVillage(villages, slug);
  if (!village) return null;
  const hero = heroVillageId(village, villages);
  return {
    title: village.title,
    subtitle: village.region && !village.title.includes(village.region) ? `Селение, ${village.region}` : "Селение на карте Иронкарты: фамилии и источники",
    background: hero ? (HERO_FILES[hero] ?? "obshchaya") : "obshchaya",
  };
}
