/** Сколько заявок модератор видит за один заход. Остальные база отдаёт следующей страницей. */
export const MODERATION_PAGE_SIZE = 50;

export const MODERATION_STATUSES = ["pending", "approved", "rejected", "all"] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

/** Диапазон PostgREST: страница 0 — строки 0–49. */
export function moderationRange(page: number, pageSize = MODERATION_PAGE_SIZE) {
  const safe = Number.isFinite(page) && page > 0 ? Math.floor(page) : 0;
  const from = safe * pageSize;
  return { from, to: from + pageSize - 1 };
}

/**
 * Подстрока фамилии для регулярного выражения Postgres (`match`).
 * Регистр не важен и для кириллицы: «суан» находит «Суановы».
 */
export function familyNamePattern(query: string) {
  const trimmed = query.trim().slice(0, 100);
  if (!trimmed) return null;
  return [...trimmed].map((char) => {
    const lower = char.toLocaleLowerCase("ru");
    const upper = char.toLocaleUpperCase("ru");
    if (lower === upper) return char.replace(/[\\.^$*+?()[\]{}|]/g, "\\$&");
    const safe = (value: string) => value.replace(/[\]\\^-]/g, "\\$&");
    return `[${safe(upper)}${safe(lower)}]`;
  }).join("");
}
