/** Чистые правила страницы «Сообщения» (без запросов к базе), см. src/routes/_authenticated/messages.tsx. */
import { personName, type SurnameForm } from "./kabinet";
import type { Lineage, LineageNode } from "./lineage";
import { personGenitive } from "./rodoslovnaya";
import type { Conversation } from "./messaging-rules";

/** «Мария Суанова», «Олег Суанов», «Алан Челехсаты»: имя и фамилия собеседника в его форме. */
export function peerName(row: Pick<Conversation, "name" | "family"> & { surname_form?: SurnameForm | null | undefined }) {
  return personName(row.name, row.family, row.surname_form ?? "m") || "Участник Иронкарты";
}

/** Время в списке: «11:08» сегодня, «вчера», «3 дек.». */
export function listWhen(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = dayDiff(date, now);
  if (days <= 0) return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "вчера";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/** Подпись дня над сообщениями: «Сегодня», «Вчера», «3 декабря», «3 декабря 2025». */
export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const days = dayDiff(date, now);
  if (days <= 0) return "Сегодня";
  if (days === 1) return "Вчера";
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** Время у сообщения: «11:05». */
export const messageTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

function dayDiff(date: Date, now: Date) {
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  return Math.round((day(now) - day(date)) / 86400000);
}

/**
 * Отметка над первым сообщением принятого диалога: «вы приняли запрос», если запрос прислали вам,
 * или «Мария приняла ваш запрос», если запрос отправили вы. У непринятых диалогов отметки нет.
 */
export function acceptedNote(
  row: Pick<Conversation, "status" | "recipient_id" | "name"> & { surname_form?: SurnameForm | null | undefined },
  userId: string | undefined,
) {
  if (row.status !== "accepted" || !userId) return null;
  if (row.recipient_id === userId) return "вы приняли запрос";
  const who = row.name?.trim() || "Участник";
  return `${who} ${row.surname_form === "f" ? "приняла" : "принял"} ваш запрос`;
}

/** Путь от корня схемы до узла фамилии; null, если фамилии на схеме нет. */
function pathTo(node: LineageNode, slug: string, trail: LineageNode[] = []): LineageNode[] | null {
  const path = [...trail, node];
  if (node.kind === "family" && node.slug === slug) return path;
  for (const child of node.children) {
    const found = pathTo(child, slug, path);
    if (found) return found;
  }
  return null;
}

function commonInTree(root: LineageNode, a: string, b: string) {
  const first = pathTo(root, a);
  const second = pathTo(root, b);
  if (!first || !second) return null;
  let shared = 0;
  while (shared < first.length && shared < second.length && first[shared]!.key === second[shared]!.key) shared++;
  // У одной фамилии общий узел — сама фамилия; ищем ближайшего предка-человека выше общего узла.
  for (let i = shared - 1; i >= 0; i--) if (first[i]!.kind === "ancestor") return first[i]!.name;
  return null;
}

/**
 * Общий предок двух фамилий по одобренной схеме рода (lineage строится только из одобренных связей):
 * ближайший предок-человек, от которого идут обе. Суановы и Суановы → Суан; Суановы и Дзагоевы → Суан.
 * Суановы и Дауровы сходятся только в селе Ксурт (братья Суан и Даур, отец не назван) → предка не называем. Если у схемы несколько версий происхождения и они расходятся, предка не называем.
 */
export function commonAncestor(lineage: Lineage | null | undefined, slugA: string | null, slugB: string | null) {
  if (!lineage || !slugA || !slugB) return null;
  const roots = lineage.versions.length ? lineage.versions.map((version) => version.root) : lineage.root ? [lineage.root] : [];
  if (!roots.length) return null;
  const names = roots.map((root) => commonInTree(root, slugA, slugB));
  const [first] = names;
  return first && names.every((name) => name === first) ? first : null;
}

/** Цвет кружка с буквами: стабильный по собеседнику, из палитры сайта (бордовый, травяной, охра). */
export function avatarTone(id: string) {
  const tones = ["tone-bordo", "tone-green", "tone-ochre"] as const;
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length]!;
}

/** «Суановых», но «Челехсаты», «Гецати»: осетинские формы на -ты/-ти не склоняются. */
export function rodGenitive(family: string) {
  const name = family.trim();
  return /(ов|ев|ёв|ин|ын)ы$/i.test(name) ? `${name.slice(0, -1)}ых` : name;
}

/**
 * Подпись о корне двух родов в шапке диалога: «оба рода от Суана», у одной фамилии «один род, от Суана».
 * Не «общий предок»: это слово оставлено для «Возможного родства», когда совпадут сами линии (решение владельца).
 */
export function rootPhrase(ancestor: string | null, sameFamily: boolean) {
  if (!ancestor) return null;
  const from = `от ${personGenitive(ancestor)}`;
  return sameFamily ? `один род, ${from}` : `оба рода ${from}`;
}
