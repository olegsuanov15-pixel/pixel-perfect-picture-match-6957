/**
 * Один публичный ответ на всех. Край хостинга отдаёт уже посчитанную страницу,
 * и база не читается заново с каждого посетителя. Личные и служебные адреса не кэшируются.
 */
const EXACT = new Set(["/", "/catalog", "/stories", "/search", "/about", "/privacy"]);
const PREFIXES = ["/surname/", "/village/", "/family/"];

export const PUBLIC_CACHE_CONTROL = "public, max-age=0, s-maxage=600, stale-while-revalidate=60";

function pathname(url: string) {
  const path = new URL(url).pathname;
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
  return path;
}

export function isPublicDocument(url: string) {
  const path = pathname(url);
  return EXACT.has(path) || PREFIXES.some((prefix) => path.startsWith(prefix));
}

/** Заголовок для удачного GET публичной страницы. null — ответ кэшировать нельзя. */
export function publicCacheControl(request: Request, response: Response) {
  if (request.method !== "GET" || response.status !== 200) return null;
  if (request.headers.has("authorization") || request.headers.has("cookie")) return null;
  if (response.headers.has("cache-control") || response.headers.has("set-cookie")) return null;
  if (!isPublicDocument(request.url)) return null;
  return PUBLIC_CACHE_CONTROL;
}
