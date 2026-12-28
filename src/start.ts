import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { publicCacheControl } from "./lib/public-cache";
import { authFetch } from "@/lib/session";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
// Токен к серверным функциям прикладывает authFetch (src/lib/session.ts), вместо attachSupabaseAuth:
// свежая сессия перед запросом, при отказе сервера обновление токена и один повтор, иначе «Сессия истекла».
const sessionMiddleware = createMiddleware({ type: "function" }).client(async ({ next }) => next({ fetch: authFetch }));

// Публичная страница одна на всех: край хостинга держит её до десяти минут. В разработке заголовок не ставим,
// иначе локальная карта застревает на старом ответе.
const publicCacheMiddleware = createMiddleware().server(async ({ next, request, handlerType }) => {
  const result = await next();
  if (!import.meta.env.PROD || handlerType === "serverFn" || result instanceof Response) return result;
  const value = publicCacheControl(request, result.response);
  if (!value || result.response.headers.has("cache-control")) return result;
  const headers = new Headers(result.response.headers);
  headers.set("cache-control", value);
  return {
    ...result,
    response: new Response(result.response.body, { status: result.response.status, statusText: result.response.statusText, headers }),
  };
});

export const startInstance = createStart(() => ({
  functionMiddleware: [sessionMiddleware],
  requestMiddleware: [publicCacheMiddleware, errorMiddleware, csrfMiddleware],
}));
