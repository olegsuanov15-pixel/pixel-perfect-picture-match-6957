import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = {
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
};
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));

const { authFetch, withSession, userMessage, onSessionExpired, SessionExpiredError, SESSION_EXPIRED, CHECK_FAILED } = await import("@/lib/session");

const rejected = () => new Response('{"t":10,"p":{"v":[{"s":{"message":{"t":1,"s":"Unauthorized: Invalid token"}},"c":"$TSR/Error"}]}}', { status: 200, headers: { "content-type": "application/json" } });
const okResponse = () => new Response('{"result":1}', { status: 200, headers: { "content-type": "application/json" } });
const sentTokens = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map(([, init]) => new Headers((init as RequestInit).headers).get("Authorization"));

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: { session: { access_token: "old" } }, error: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("authFetch: серверные функции", () => {
  it("обычный вход: один запрос со свежим токеном", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    await authFetch("/_serverFn/x", { method: "GET" });
    expect(sentTokens(fetchMock)).toEqual(["Bearer old"]);
    expect(auth.refreshSession).not.toHaveBeenCalled();
  });

  it("истёкший токен: сервер отказал, токен обновлён, запрос повторён один раз", async () => {
    auth.refreshSession.mockResolvedValueOnce({ data: { session: { access_token: "new" } }, error: null });
    const fetchMock = vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValueOnce(okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const response = await authFetch("/_serverFn/x", { method: "GET" });
    expect(await response.text()).toBe('{"result":1}');
    expect(sentTokens(fetchMock)).toEqual(["Bearer old", "Bearer new"]);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("refresh token удалён или отозван: выход без ошибки и «Сессия истекла»", async () => {
    auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: Object.assign(new Error("Invalid Refresh Token: Refresh Token Not Found"), { status: 400, name: "AuthApiError" }) });
    vi.stubGlobal("fetch", vi.fn(async () => rejected()));
    const heard = vi.fn();
    const stop = onSessionExpired(heard);
    await expect(authFetch("/_serverFn/x")).rejects.toBeInstanceOf(SessionExpiredError);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(heard).toHaveBeenCalledOnce();
    stop();
  });

  it("нет связи при обновлении: сессию не трогаем, просим повторить", async () => {
    auth.signOut.mockClear();
    auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: Object.assign(new Error("Failed to fetch"), { status: 0, name: "AuthRetryableFetchError" }) });
    vi.stubGlobal("fetch", vi.fn(async () => rejected()));
    await expect(authFetch("/_serverFn/x")).rejects.toThrow(CHECK_FAILED);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("одновременные запросы обновляют токен один раз", async () => {
    auth.refreshSession.mockClear();
    auth.refreshSession.mockResolvedValue({ data: { session: { access_token: "new" } }, error: null });
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: RequestInit) => (new Headers(init?.headers).get("Authorization") === "Bearer new" ? okResponse() : rejected())));
    await Promise.all([authFetch("/a"), authFetch("/b"), authFetch("/c")]);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  });
});

describe("withSession: прямые запросы к базе", () => {
  it("JWT expired → обновить и повторить", async () => {
    auth.refreshSession.mockResolvedValueOnce({ data: { session: { access_token: "new" } }, error: null });
    const run = vi.fn().mockResolvedValueOnce({ data: null, error: { code: "PGRST303", message: "JWT expired" } }).mockResolvedValueOnce({ data: [1], error: null });
    expect(await withSession(run)).toEqual({ data: [1], error: null });
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("обычная ошибка базы не трогает сессию", async () => {
    const run = vi.fn().mockResolvedValue({ data: null, error: { code: "23505", message: "duplicate key" } });
    expect((await withSession(run)).error).toBeTruthy();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("userMessage: только по-русски", () => {
  it.each([
    [new Error("Unauthorized: Invalid token"), SESSION_EXPIRED],
    [new Error("Unauthorized: No authorization header provided"), SESSION_EXPIRED],
    [new SessionExpiredError(), SESSION_EXPIRED],
    [new Error("Failed to fetch"), "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз."],
    [new Error("duplicate key value violates unique constraint"), "Не удалось выполнить действие. Попробуйте ещё раз."],
    [new Error("Не удалось сохранить линию"), "Не удалось сохранить линию"],
    [new Error("Фото: JPG, PNG или WebP, до 2 МБ"), "Фото: JPG, PNG или WebP, до 2 МБ"],
    [null, "Не удалось выполнить действие. Попробуйте ещё раз."],
  ])("%s", (error, expected) => expect(userMessage(error)).toBe(expected));
});
