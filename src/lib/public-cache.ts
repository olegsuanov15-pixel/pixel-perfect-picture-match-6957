/**
 * Один публичный ответ на всех. Край хостинга (Vercel CDN) пять минут отдаёт уже посчитанную
 * страницу, а потом ещё сутки отдаёт её, пока в фоне считается новая: база не читается заново
 * с каждого посетителя. Вход в аккаунт работает только в браузере, поэтому в HTML этих страниц
 * нет личных данных. Личные и служебные адреса не кэшируются.
 * Новая выкладка на Vercel начинается с пустого кэша.
 */
const EXACT = new Set(["/", "/catalog", "/stories", "/search", "/about", "/privacy", "/robots.txt", "/sitemap.xml"]);
const PREFIXES = ["/surname/", "/village/", "/family/", "/og/"];

/** Только для края Vercel: браузеру этот заголовок не отдаётся. */
export const CDN_CACHE_CONTROL = "max-age=300, stale-while-revalidate=86400";
/** Браузер каждый раз спрашивает край: после выкладки посетитель сразу видит новую версию. */
export const BROWSER_CACHE_CONTROL = "public, max-age=0, must-revalidate";

function pathname(url: string) {
  const path = new URL(url).pathname;
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
  return path;
}

export function isPublicDocument(url: string) {
  const path = pathname(url);
  return EXACT.has(path) || PREFIXES.some((prefix) => path.startsWith(prefix));
}

/** Удачный ответ или переход (адрес вкладки, старый адрес): его можно держать на краю. */
const CACHEABLE = new Set([200, 301, 307, 308]);

/** Заголовки кэша для GET публичной страницы. null — ответ кэшировать нельзя. */
export function publicCacheHeaders(request: Request, response: Response): Record<string, string> | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!CACHEABLE.has(response.status)) return null;
  if (response.headers.has("set-cookie")) return null;
  if (request.headers.has("authorization")) return null;
  if (!isPublicDocument(request.url)) return null;
  return { "vercel-cdn-cache-control": CDN_CACHE_CONTROL, "cache-control": BROWSER_CACHE_CONTROL };
}

/** Ответ с заголовками кэша, если страница публичная. */
export function withPublicCache(request: Request, response: Response): Response {
  const extra = publicCacheHeaders(request, response);
  if (!extra) return response;
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
