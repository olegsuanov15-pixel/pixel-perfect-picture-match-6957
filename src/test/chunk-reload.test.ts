import { beforeEach, describe, expect, it, vi } from "vitest";

describe("chunk-reload", () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
  });

  it("узнаёт ошибки загрузки кусков в разных браузерах", async () => {
    const { isChunkLoadError } = await import("@/lib/chunk-reload");
    expect(
      isChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module: https://x/assets/a.js"),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(new TypeError("error loading dynamically imported module: https://x/a.js")),
    ).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/a.css"))).toBe(true);
    expect(isChunkLoadError(new Error("База временно недоступна"))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it("перезагружает один раз, повтор в ту же минуту блокируется меткой", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const first = await import("@/lib/chunk-reload");
    expect(first.reloadForStaleChunks()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("ironkarta:chunk-reload-at")).not.toBeNull();
    // Новая загрузка страницы: модуль заново, метка в sessionStorage осталась.
    vi.resetModules();
    const second = await import("@/lib/chunk-reload");
    expect(second.reloadForStaleChunks()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("через минуту снова можно перезагрузить (следующая выкладка)", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    sessionStorage.setItem("ironkarta:chunk-reload-at", String(Date.now() - 61_000));
    const { reloadForStaleChunks } = await import("@/lib/chunk-reload");
    expect(reloadForStaleChunks()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
