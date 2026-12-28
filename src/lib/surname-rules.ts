import { z } from 'zod';
import type { MarkRecord } from './catalog-rules';
export const cardTypes = { version: 'Версия', legend: 'Предание', document: 'Документ', village: 'Сведения о селе' } as const;
const archiveHosts = ['cgarso.ru', 'archive.gov.ge'];
/** How a source card presents itself: label, tint and certainty come from the card's own data, never from its position. */
export function sourceKind(card: { type: string; source_url: string }) {
  if (card.type === 'book') return { uncertain: false, retold: false, tint: 'source-document', label: 'Издание' };
  const uncertain = card.type === 'version' || card.type === 'legend';
  let host = '';
  try { host = new URL(card.source_url).hostname.replace(/^www\./, ''); } catch { /* no link */ }
  const retold = card.type === 'document' && !archiveHosts.some(a => host === a || host.endsWith(`.${a}`));
  const base = cardTypes[card.type as keyof typeof cardTypes] ?? card.type;
  const tint = card.type === 'legend' ? 'source-tradition' : card.type === 'version' ? 'source-alternative' : 'source-document';
  return { uncertain, retold, tint, label: retold ? `${base} · в пересказе` : base };
}
export const sourceUrl = z.string().trim().max(1000).refine(v => { if (!v) return true; try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } }, 'Укажите ссылку http или https');
export const storyInput = z.object({ familyId: z.string().uuid(), kind: z.enum(['share','correction']), text: z.string().trim().min(1,'Добавьте текст истории').max(3000,'Не больше 3000 символов'), sourceUrl: sourceUrl.default(''), contactConsent: z.boolean().default(false), consent: z.literal(true,{message:'Нужно согласие на обработку данных'}), website: z.string().max(200).default(''), captcha: z.string().max(4000).optional() });
export const cardInput = z.object({ id: z.string().uuid().optional(), family_id: z.string().uuid(), type: z.enum(['version','legend','document','village']), title: z.string().trim().min(1).max(200), summary: z.string().trim().min(1).max(400), source_title: z.string().trim().max(200), source_url: sourceUrl, sort_order: z.number().int().min(0), status: z.enum(['draft','published']), origin: z.enum(['admin','user','ai']) });
export type SurnameCard = z.infer<typeof cardInput>;

/** «Гутнов Ф. Х., …» → «Гутнов»: the author at the head of a citation. */
export function citationAuthor(source: string) {
  return source.trim().match(/^(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)\s+\p{Lu}\.\s?(?:\p{Lu}\.)?/u)?.[1] ?? "";
}
/** A printed edition (book, collection, issue), as opposed to a web page such as «Потерянная Осетия: Тли». */
export function citesEdition(source: string) {
  return Boolean(citationAuthor(source)) || /(?<!\p{L})(?:с\.\s?\d|Вып\.|сост\.|изд\.|ISBN)/u.test(source);
}
/**
 * House rules for a card (owner, 4 Dec 2026): no author in the title, the source only in the caption,
 * and a printed edition always with its year. Returns the problem in words, or null.
 */
export function cardRuleError(card: { title: string; source_title: string }): string | null {
  const author = citationAuthor(card.source_title);
  const stem = author.length > 4 ? author.slice(0, -1) : author;
  if (/(?<!\p{L})\p{Lu}\.\s?(?:\p{Lu}\.\s?)?\p{Lu}\p{Ll}+/u.test(card.title) || (stem && card.title.toLowerCase().includes(stem.toLowerCase())))
    return "Уберите автора из заголовка: автор и издание указываются только в подписи источника";
  if (citesEdition(card.source_title) && !/(?<!\d)(1[5-9]|20)\d\d(?!\d)/.test(card.source_title))
    return "Укажите год издания в подписи источника, например «Гутнов Ф. Х., «Осетинские фамилии», 2012, с. 365»";
  return null;
}
/** The card as it may be saved: the same fields plus the house rules. */
export const cardSave = cardInput.superRefine((card, ctx) => {
  const problem = cardRuleError(card);
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: [/автор/.test(problem) ? "title" : "source_title"] });
});
export function groupedCities(marks: MarkRecord[]) {
  const groups = new Map<string,{country:string;city:string|null;count:number}>();
  for (const mark of marks) {
    if (mark.status !== 'approved' || !mark.consent_to_publish) continue;
    const key = JSON.stringify([mark.country,mark.city]);
    const group = groups.get(key);
    if (group) group.count++; else groups.set(key,{country:mark.country,city:mark.city,count:1});
  }
  return [...groups.values()].sort((a,b) => b.count-a.count || a.country.localeCompare(b.country,'ru'));
}
/** Разрешённые сайты (PRODUCT.md, принцип 6): подпись ссылки словами, не голым адресом. */
const SITE_LABELS: [RegExp, string][] = [
  [/(^|\.)lostosetia\.ru$/, "Смотреть на «Потерянной Осетии»"],
  [/(^|\.)rsl\.ru$/, "Смотреть в РГБ"],
  [/(^|\.)soigsi\.com$/, "Смотреть на сайте СОИГСИ"],
  [/(^|\.)cgarso\.ru$/, "Смотреть в ЦГА РСО-А"],
  [/(^|\.)archive\.gov\.ge$/, "Смотреть в Национальном архиве Грузии"],
  [/(^|\.)as-ir\.ru$/, "Смотреть в реестре АС-ИР"],
];

/** Подпись ссылки на источник: «Смотреть на «Потерянной Осетии»», «Смотреть в РГБ»; чужой сайт: «Открыть источник». */
export function sourceLinkLabel(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return SITE_LABELS.find(([re]) => re.test(host))?.[1] ?? "Открыть источник";
  } catch {
    return "";
  }
}

export function shortSource(url: string) {
  try { const u = new URL(url); return decodeURI(`${u.hostname.replace(/^www\./,'')}${u.pathname}`).replace(/\/$/,''); } catch { return ''; }
}