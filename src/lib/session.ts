/**
 * Сессия входа для запросов браузера (отчёт docs/otchet-2026-12-12-vhod.md).
 *
 * Сервер (requireSupabaseAuth) проверяет access token строго по сроку, без запаса, а браузер обновляет его
 * только когда до конца срока по ЕГО часам меньше 90 с. Часы устройства отстают, вкладка проснулась после сна:
 * на сервер уходит уже истёкший токен, и сервер отвечает «Unauthorized: Invalid token».
 * Поэтому: перед запросом берём сессию из getSession (она обновляет истёкшую), при отказе сервера один раз
 * принудительно обновляем токен (refreshSession) и повторяем запрос. Не обновился: выходим локально и
 * показываем «Сессия истекла, войдите снова» с возвратом на ту же страницу.
 */
import { supabase } from "@/integrations/supabase/client";

export const SESSION_EXPIRED = "Сессия истекла, войдите снова";

/** Ошибка, по которой интерфейс показывает «Сессия истекла» и кнопку входа. */
export class SessionExpiredError extends Error {
  constructor() {
    super(SESSION_EXPIRED);
    this.name = "SessionExpiredError";
  }
}

/** Ответ сервера или базы означает «токен не принят». */
export function isAuthFailure(value: unknown): boolean {
  const text = typeof value === "string" ? value : value instanceof Error ? value.message : String((value as { message?: unknown })?.message ?? "");
  const code = String((value as { code?: unknown })?.code ?? "");
  return /Unauthorized: (Invalid token|No authorization|No token|No user ID)|JWT expired|invalid JWT|jwt (malformed|expired)|bad_jwt/i.test(text) || code === "PGRST301" || code === "PGRST303";
}

type Refreshed = { token: string } | { failed: "auth" | "network" };

// auth-js сам выходит (SIGNED_OUT), когда refresh не принят, и корень перезагружает маршрут раньше нас:
// флаг говорит обёртке закрытых страниц, что это «сессия истекла», а не «не входил».
let expiredFlag = false;
// При загрузке страницы auth-js сам пробует обновить сохранённую сессию и, если refresh не принят, стирает её
// до первой проверки маршрута. Запоминаем, что сессия в браузере была; живая сессия (INITIAL_SESSION с сессией,
// вход, обновление токена) снимает отметку, так что обычный «Выйти» потом не выглядит как «сессия истекла».
export function sessionInStorage() {
  try {
    return Object.keys(window.localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
  } catch {
    return false;
  }
}
let storedAtStart = typeof window !== "undefined" && sessionInStorage();
if (typeof window !== "undefined" && typeof supabase?.auth?.onAuthStateChange === "function") {
  supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) storedAtStart = false;
  });
}

/** Сессия только что истекла (refresh не принят или сохранённая сессия не ожила при загрузке); читается один раз. */
export function takeSessionExpired() {
  const was = expiredFlag || storedAtStart;
  expiredFlag = false;
  storedAtStart = false;
  return was;
}
let refreshing: Promise<Refreshed> | null = null;

/** Один общий refresh на все одновременные запросы. failed: "auth" — сервис входа отказал (refresh token удалён,
 * отозван, уже использован); "network" — нет связи, сессию не трогаем. */
export function refreshToken(): Promise<Refreshed> {
  refreshing ??= supabase.auth
    .refreshSession()
    .then(({ data, error }): Refreshed => {
      if (data.session?.access_token && !error) return { token: data.session.access_token };
      const status = (error as { status?: number } | null)?.status ?? 0;
      const failed = error && (error.name === "AuthRetryableFetchError" || status === 0 || status >= 500) ? "network" : "auth";
      if (failed === "auth") expiredFlag = true;
      return { failed };
    })
    .catch((): Refreshed => ({ failed: "network" }))
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Вход не удалось подтвердить, но сессия цела (сбой сети или сервера): просим повторить, не разлогиниваем. */
export const CHECK_FAILED = "Не удалось проверить вход. Попробуйте ещё раз.";

/** Текущий токен; истёкший getSession обновляет сам. */
export async function currentToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

type ExpiredListener = () => void;
const listeners = new Set<ExpiredListener>();
/** Корень приложения подписывается и уводит на вход (закрытые страницы) или показывает уведомление. */
export function onSessionExpired(listener: ExpiredListener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let expiring = false;
/** Обновить не удалось: выйти без ошибки и сообщить интерфейсу. */
export async function expireSession() {
  if (expiring) return;
  expiring = true;
  try {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    listeners.forEach((listener) => listener());
  } finally {
    expiring = false;
  }
}

/**
 * Fetch для серверных функций: свежий токен в заголовке, при отказе сервера обновить токен и повторить один раз.
 * Сервер отдаёт ошибку статусом 200 в теле ответа, поэтому тело читается из копии ответа.
 */
export async function authFetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const send = (token: string | null) => {
    const headers = new Headers(init?.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    else headers.delete("Authorization");
    return fetch(url, { ...init, headers });
  };
  const token = await currentToken();
  const first = await send(token);
  if (!token || !(await rejectedToken(first))) return first;
  const renewed = await refreshToken();
  if ("token" in renewed) {
    const second = await send(renewed.token);
    if (!(await rejectedToken(second))) return second;
    throw new Error(CHECK_FAILED);
  }
  if (renewed.failed === "network") throw new Error(CHECK_FAILED);
  await expireSession();
  throw new SessionExpiredError();
}

async function rejectedToken(response: Response) {
  if (response.status === 401) return true;
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("json") && !type.includes("text")) return false;
  try {
    return /"Unauthorized: (Invalid token|No user ID)/.test(await response.clone().text());
  } catch {
    return false;
  }
}

/**
 * Прямой запрос браузера к базе (supabase.from/storage): при отказе по токену обновить токен и повторить один раз.
 * run возвращает результат supabase-js ({ data, error }).
 */
export async function withSession<T extends { error: unknown }>(run: () => PromiseLike<T>): Promise<T> {
  const first = await run();
  if (!first.error || !isAuthFailure(first.error)) return first;
  const renewed = await refreshToken();
  if ("token" in renewed) {
    const second = await run();
    if (!second.error || !isAuthFailure(second.error)) return second;
    throw new Error(CHECK_FAILED);
  }
  if (renewed.failed === "network") throw new Error(CHECK_FAILED);
  await expireSession();
  throw new SessionExpiredError();
}

/**
 * Текст ошибки для человека: русский текст сервера оставляем, английский и технический заменяем.
 * Пользователю никогда не показываем сырые сообщения вида «Unauthorized: Invalid token».
 */
export function userMessage(error: unknown, fallback = "Не удалось выполнить действие. Попробуйте ещё раз."): string {
  if (error instanceof SessionExpiredError || isAuthFailure(error)) return SESSION_EXPIRED;
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(text)) return "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.";
  // Русский текст (наши сообщения сервера и форм) показываем как есть; технический английский никогда.
  const cyrillic = (text.match(/[а-яё]/gi) ?? []).length;
  const latin = (text.match(/[a-z]/gi) ?? []).length;
  const technical = /\b(error|unauthori[sz]ed|token|jwt|bearer|violat\w*|constraint|relation|column|function|permission|denied|null|undefined|failed|invalid|exception|fetch)\b/i;
  if (cyrillic > 0 && cyrillic >= latin && !technical.test(text) && text.length <= 300) return text;
  return fallback;
}
