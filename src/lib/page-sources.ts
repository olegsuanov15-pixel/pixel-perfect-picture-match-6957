/**
 * Вкладка «Источники» (задание 9.12.2026, п. 2): все источники страницы фамилии одним списком, по книге.
 * Собирает карточки, связи родословной (все версии и ӕрвадӕлтӕ), сёла (переписи 1863 и 1886, Марзоев,
 * «Потерянная Осетия»), известных представителей и семейное предание. Строка книги: «Гутнов, 2012: с. 7, 511»,
 * «Перепись 1886: т. 3, с. 16». Порядок: книги, переписи, сайты, семейное предание (самое низкое доверие).
 */
import type { Evidence, Lineage, LineageNode, RelatedFamily } from "./lineage";

export type PageSourceRef = { pages: string[]; url?: string | null };
export type PageSourceGroup = { key: string; label: string; detail: string; url: string | null; rank: number };

type Book = { key: string; label: string; rank: number };

/** Короткое имя книги по её полному описанию (source_title карточки или citation документа). */
export function shortBook(title: string): Book {
  const t = title.replace(/\s+/g, " ").trim();
  const vol = (re: RegExp) => t.match(re)?.[1]?.replace(/\.$/, "");
  if (/семейн\S* (предани|архив)/i.test(t)) {
    const who = t.match(/по семейному преданию ([^,·;]+)/i)?.[1]?.trim();
    return { key: `predanie:${who ?? ""}`, label: who ? `Семейное предание ${who}` : "Семейное предание", rank: 90 };
  }
  if (/Века и люди/i.test(t)) {
    const v = vol(/[Вв]ып\.\s*(\d)/) ?? (/2004/.test(t) ? "2" : "1");
    return { key: `veka:${v}`, label: `Гутнов, «Века и люди», вып. ${v}, ${v === "2" ? 2004 : 2001}`, rank: 11 };
  }
  if (/Гутнов/i.test(t) || /Осетинские фамилии/i.test(t)) return { key: "gutnov", label: "Гутнов, 2012", rank: 10 };
  if (/Тагаурские князья/i.test(t)) return { key: "tagaur", label: "Марзоев, «Тагаурские князья», 2018", rank: 21 };
  if (/Фамилии Осетии/i.test(t)) {
    const v = vol(/[Вв]ып\.\s*(\d+(?:\.\s*Ч\.\s*[IV]+)?)/)?.replace(/\.\s*Ч\.\s*/, ", ч. ");
    return { key: `marzoev:${v ?? ""}`, label: `Марзоев, «Фамилии Осетии»${v ? `, вып. ${v}` : ""}`, rank: 20 };
  }
  if (/Генеалогия народов Кавказа/i.test(t)) {
    const v = vol(/[Вв]ып\.\s*([IVXLC]+)/);
    return { key: `geneal:${v ?? ""}`, label: `«Генеалогия народов Кавказа»${v ? `, вып. ${v}` : ""}`, rank: 25 };
  }
  if (/Челехсаты/i.test(t)) return { key: "chelekhsaty", label: "Челехсаты, «Осетия и осетины», 2009", rank: 30 };
  if (/Цагаева/i.test(t)) {
    const v = vol(/Ч(?:асть|\.)\s*(\d)/);
    return { key: `tsagaeva:${v ?? ""}`, label: `Цагаева, «Топонимия Северной Осетии»${v ? `, ч. ${v}` : ""}`, rank: 31 };
  }
  if (/Тменов/i.test(t)) return { key: "tmenov", label: "Тменов, «Средневековые памятники», 1984", rank: 32 };
  if (/Блиев|История Осетии/i.test(t)) return { key: "bliev", label: "Блиев, Бзаров, «История Осетии», 2000", rank: 33 };
  if (/Именной список|1863/i.test(t)) return { key: "census1863", label: "Перепись 1863", rank: 40 };
  if (/Посемейные списки|1886/i.test(t)) return { key: "census1886", label: "Перепись 1886", rank: 41 };
  if (/Потерянная Осетия|lostosetia/i.test(t)) return { key: "lostosetia", label: "«Потерянная Осетия»", rank: 50 };
  if (/soigsi/i.test(t)) return { key: "soigsi", label: "СОИГСИ", rank: 51 };
  const plain = t.replace(/,?\s*с\.\s*[\d,\s–-]+$/, "").trim();
  return { key: `other:${plain}`, label: plain || "Источник", rank: 60 };
}

/** «…, 2012, с. 7» → «7»; «с. 303, 329» → «303», «329». */
export function pagesIn(text: string | null | undefined): string[] {
  const match = text?.match(/с\.\s*([\d][\d,\s–-]*)/);
  return match ? match[1]!.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean) : [];
}

export type PageSourceInput = {
  cards: { source_title: string; source_url: string | null }[];
  lineage: Lineage;
  related: RelatedFamily[];
  censusVillages: {
    sources: { source: string; page: string | null }[];
    census: { год: number; том: string | null; страницы: string[] }[];
  }[];
  homeVillageSources?: unknown;
  notable: { source_document_id: string; page: string }[];
  notableBooks: Record<string, string>;
  monuments: { id: number }[];
  /** Факты из книг (book_facts): книга и печатная страница. */
  facts?: { author: string | null; title: string; printed_page: string | null }[];
};

function walk(node: LineageNode | null, out: Evidence[]) {
  if (!node) return;
  out.push(...node.evidence);
  for (const child of node.children) walk(child, out);
}

const byNumber = (a: string, b: string) => (Number.parseInt(a, 10) || 0) - (Number.parseInt(b, 10) || 0) || a.localeCompare(b, "ru");

export function pageSources(input: PageSourceInput): PageSourceGroup[] {
  const groups = new Map<string, Book & { pages: Set<string>; volumes: Map<string, Set<string>>; url: string | null; objects: Set<number> }>();
  const add = (title: string, pages: string[], url?: string | null, volume?: string | null) => {
    if (!title.trim()) return;
    const book = shortBook(title);
    let group = groups.get(book.key);
    if (!group) {
      group = { ...book, pages: new Set(), volumes: new Map(), url: null, objects: new Set() };
      groups.set(book.key, group);
    }
    if (volume) {
      const set = group.volumes.get(volume) ?? new Set();
      pages.forEach((p) => set.add(p));
      group.volumes.set(volume, set);
    } else pages.forEach((p) => group!.pages.add(p));
    if (url && !group.url && /^https:\/\//.test(url) && !/lostosetia/.test(url)) group.url = url;
    const object = url?.match(/lostosetia\.ru\/object\/(\d+)/)?.[1];
    if (object) group.objects.add(Number(object));
  };

  for (const card of input.cards) add(card.source_title, pagesIn(card.source_title), card.source_url);
  const evidence: Evidence[] = [];
  for (const version of input.lineage.versions) walk(version.root, evidence);
  walk(input.lineage.root, evidence);
  for (const item of input.related) evidence.push(...item.evidence);
  for (const item of evidence) {
    const title = item.card.source_title ?? "";
    add(title, item.page ? [item.page] : pagesIn(title), item.card.source_url);
  }
  for (const village of input.censusVillages) {
    for (const source of village.sources) add(source.source, source.page ? [source.page] : pagesIn(source.source));
    for (const row of village.census)
      add(row.год === 1863 ? "Именной список 1863" : "Посемейные списки 1886", row.страницы, null, row.год === 1886 ? row.том : null);
  }
  if (Array.isArray(input.homeVillageSources))
    for (const item of input.homeVillageSources as { url?: unknown; source?: unknown }[])
      if (typeof item?.url === "string") add(typeof item.source === "string" ? item.source : item.url, [], item.url);
  for (const person of input.notable) {
    const book = input.notableBooks[person.source_document_id];
    if (book) add(book, [person.page]);
  }
  for (const fact of input.facts ?? []) add(`${fact.author ?? ""} ${fact.title}`, fact.printed_page ? [fact.printed_page] : []);
  for (const monument of input.monuments) add("Потерянная Осетия", [], `https://lostosetia.ru/object/${monument.id}/`);

  return [...groups.values()]
    .map((group) => {
      const parts: string[] = [];
      for (const [volume, pages] of [...group.volumes].sort((a, b) => byNumber(a[0], b[0])))
        parts.push(`т. ${volume}${pages.size ? `, с. ${[...pages].sort(byNumber).join(", ")}` : ""}`);
      if (group.pages.size) parts.push(`с. ${[...group.pages].sort(byNumber).join(", ")}`);
      if (group.objects.size) {
        const list = [...group.objects].sort((a, b) => a - b);
        parts.push(`${list.length === 1 ? "объект" : "объекты"} ${list.join(", ")}`);
      }
      const url = group.url ?? (group.objects.size === 1 ? `https://lostosetia.ru/object/${[...group.objects][0]}/` : group.objects.size ? "https://lostosetia.ru/" : null);
      return { key: group.key, label: group.label, detail: parts.join("; "), url, rank: group.rank };
    })
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, "ru"));
}
