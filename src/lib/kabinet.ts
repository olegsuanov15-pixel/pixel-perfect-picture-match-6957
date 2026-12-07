/** Чистые правила личного кабинета «Мой род» (без запросов к базе), см. src/components/ironkarta/kabinet.tsx. */
import type { Conversation } from "./messaging-rules";

/**
 * Фамилия одного человека из названия рода: «Суановы» → «Суанов», «Цаллаговы» → «Цаллагов», «Бегизовы» → «Бегизов»,
 * «Дзантиевы» → «Дзантиев», «Калоевы» → «Калоев», «Ильины» → «Ильин». Другие окончания остаются как есть.
 */
export function surnameSingular(family: string) {
  const name = family.trim();
  if (/(ов|ев|ёв|ин|ын)ы$/i.test(name)) return name.slice(0, -1);
  return name;
}

/**
 * Женская форма: «Суановы» → «Суанова», «Дзантиевы» → «Дзантиева», «Ильины» → «Ильина». В реестре АС-ИР
 * женских русских форм нет, поэтому только правило; другие окончания («Кусуанти») не меняются.
 */
export function surnameFeminine(family: string) {
  const name = family.trim();
  if (/(ов|ев|ёв|ин|ын)ы$/i.test(name)) return `${name.slice(0, -1)}а`;
  return name;
}

export type SurnameForm = "m" | "f";

/**
 * Есть ли у фамилии отдельная женская форма. У осетинских форм на -ты/-ти и других, не на -ов/-ев/-ин
 * («Дзаттиаты», «Челехсаты», «Гецати»), она совпадает с мужской: выбор формы таким фамилиям не показываем.
 */
export const hasFeminineForm = (family: string | null | undefined) =>
  Boolean(family?.trim()) && surnameFeminine(family!) !== surnameSingular(family!);

/** Фамилия одного человека в выбранной форме; по умолчанию мужская. */
export const surnameOf = (family: string, form: SurnameForm | null | undefined = "m") =>
  form === "f" ? surnameFeminine(family) : surnameSingular(family);

/** «Олег Суанов» / «Мария Суанова»: имя и фамилия в единственном числе. Без имени — только фамилия. */
export function personName(
  displayName: string | null | undefined,
  family: string | null | undefined,
  form: SurnameForm | null | undefined = "m",
) {
  return [displayName?.trim(), family?.trim() ? surnameOf(family, form) : ""].filter(Boolean).join(" ");
}

type WorldMark = { id: string; country: string; city: string | null };

/**
 * Цифры «по миру» из одобренных публичных отметок фамилии (public_map_points).
 * Город с наибольшим числом отметок показывается, только если он один такой и в нём больше одной отметки:
 * при равенстве «больше всего» было бы неправдой.
 */
export function worldStats(marks: readonly WorldMark[]) {
  const countries = [...new Set(marks.map((mark) => mark.country.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "ru"),
  );
  const byCity = new Map<string, number>();
  for (const mark of marks) {
    const city = mark.city?.trim();
    if (city) byCity.set(city, (byCity.get(city) ?? 0) + 1);
  }
  const sorted = [...byCity.entries()].sort((a, b) => b[1] - a[1]);
  const [first, second] = sorted;
  const topCity = first && first[1] > 1 && (!second || second[1] < first[1]) ? { city: first[0], count: first[1] } : null;
  return { countries, count: marks.length, topCity };
}

/** «1 страна», «3 страны», «5 стран»; так же для отметок. */
export function plural(n: number, [one, few, many]: [string, string, string]) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  return word;
}

type OwnMark = { id: string; country: string; city: string | null; status: string };

/**
 * Строка «Ваша отметка» из настоящих отметок участника. Флаг «показывать меня на карте» сам по себе отметкой не
 * является: без отметки пишем, что её нет (раньше профиль говорил «Показан на карте» и «Вы пока не отправили отметок»).
 */
export function ownMarkState(marks: readonly OwnMark[], showOnMap: boolean) {
  const approved = marks.find((mark) => mark.status === "approved");
  const pending = marks.find((mark) => mark.status === "pending");
  const mark = approved ?? pending ?? marks[0] ?? null;
  if (!mark) return { kind: "none" as const, place: "", markId: null };
  const place = mark.city?.trim() || mark.country;
  if (approved && showOnMap) return { kind: "shown" as const, place, markId: approved.id };
  if (approved) return { kind: "hidden" as const, place, markId: null };
  if (pending) return { kind: "pending" as const, place, markId: null };
  return { kind: "rejected" as const, place, markId: null };
}

/** Новое во «Входящих»: запросы мне, которые ждут ответа, и диалоги с непрочитанными сообщениями. */
export function inboxNews(conversations: readonly Conversation[], userId: string) {
  return conversations
    .filter(
      (row) =>
        !row.blocked &&
        ((row.status === "pending" && row.recipient_id === userId) || (row.status === "accepted" && row.unread > 0)),
    )
    .map((row) => ({ ...row, kind: row.status === "pending" ? ("request" as const) : ("message" as const) }));
}

/** Сколько нового для красной цифры колокольчика (только входящие, модерация сюда не входит). */
export function newCount(conversations: readonly Conversation[] | undefined, userId: string | undefined) {
  return userId && conversations ? inboxNews(conversations, userId).length : 0;
}

/** «сегодня», «вчера», «3 дек.». */
export function shortWhen(iso: string, now = new Date()) {
  const date = new Date(iso);
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const diff = Math.round((day(now) - day(date)) / 86400000);
  if (diff <= 0) return "сегодня";
  if (diff === 1) return "вчера";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/** Кто следующий в линии, в родительном падеже для кнопки: «Добавить отца», «Добавить прадеда». */
export function nextGenerationGenitive(generation: number) {
  return ["себя", "отца", "деда", "прадеда", "прапрадеда"][generation] ?? "предка";
}

/** Имя по отчеству, только для однозначного «-ович»: «Давидович» → «Давид». Остальное не угадываем. */
export function nameFromPatronymic(patronymic: string | null | undefined) {
  const value = patronymic?.trim() ?? "";
  const match = value.match(/^([А-ЯЁ][а-яё]+[бвгдзклмнпрстфхжшщц])ович$/);
  return match ? match[1]! : null;
}

/** «Записано три поколения: вы, отец и дед». Число в начале фразы словом, рядом все, кого оно считает. */
export function lineCountPhrase(labels: readonly string[]) {
  const n = labels.length;
  const words = ["", "одно", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять", "десять"];
  const count = words[n] ?? String(n);
  const noun = plural(n, ["поколение", "поколения", "поколений"]);
  const list = labels.length > 1 ? `${labels.slice(0, -1).join(", ")} и ${labels.at(-1)}` : (labels[0] ?? "");
  return `Записано ${count} ${noun}: ${list}`;
}

type BellEvent = { id: string; at: string };

/** Ключ «просмотрено до» колокольчика в localStorage: у каждого пользователя свой. */
export const bellSeenKey = (userId: string) => `ironkarta-bell-seen:${userId}`;

/**
 * Красная цифра колокольчика: новые входящие + решения модерации после последнего открытия колокольчика
 * + админу всё, что ждёт проверки. Модерация во «Входящие» не попадает.
 */
export function bellCount(
  inboxNew: number,
  events: readonly BellEvent[],
  seenAt: string | null,
  pending: { marks: number; stories: number; reports: number } | null,
) {
  const fresh = events.filter((event) => !seenAt || event.at > seenAt).length;
  const queue = pending ? pending.marks + pending.stories + pending.reports : 0;
  return inboxNew + fresh + queue;
}

/**
 * Сводка рода в «Мой род» — пересказ предания из источника, а не установленный факт:
 * «По преданию, предок Суан из с. Ксурт. …». Первое слово с маленькой буквы, кроме названий
 * («По преданию, Дзагоевы пошли от Суановых…»).
 */
export function legendSummary(summary: string) {
  const text = summary.trim();
  if (!text) return "";
  const first = text.split(/\s/, 1)[0]!;
  const common = ["Предок", "От", "У"].includes(first);
  return `По преданию, ${common ? text.charAt(0).toLowerCase() + text.slice(1) : text}`;
}
