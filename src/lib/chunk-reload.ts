// Вкладка, открытая до выкладки, держит ссылки на старые куски сборки
// (index-XXXX.js и т. п.). После выкладки их уже нет на сервере (404), и
// переход по ссылке падает на загрузке куска. Тогда один раз перезагружаем
// страницу: браузер получит новую сборку. Метка в sessionStorage не даёт
// перезагружаться по кругу, если кусок не грузится и после перезагрузки.

const RELOAD_KEY = "ironkarta:chunk-reload-at";
// Повторная автоматическая перезагрузка не раньше, чем через минуту.
const RELOAD_GUARD_MS = 60_000;

let reloading = false;

/**
 * Встроенный в HTML скрипт (до файлов сборки). Нужен, когда браузер показал старый
 * HTML из кэша («Назад», восстановление вкладки), а файлов его сборки на сервере уже
 * нет: тогда не запускается ни одна строка сайта, карта серая и ничего не нажимается.
 * Ловит ошибку загрузки файла из /assets/ и один раз перезагружает страницу с той же
 * меткой в sessionStorage, что и reloadForStaleChunks.
 */
export const STALE_ASSET_GUARD_SCRIPT = `(function(){var K=${JSON.stringify(RELOAD_KEY)},G=${RELOAD_GUARD_MS};addEventListener("error",function(e){var t=e.target,u="";if(!t||!t.tagName)return;if(t.tagName==="SCRIPT")u=t.src;else if(t.tagName==="LINK"&&(t.rel==="modulepreload"||t.rel==="stylesheet"))u=t.href;if(!u||u.indexOf("/assets/")<0)return;try{var l=Number(sessionStorage.getItem(K))||0;if(Date.now()-l<G)return;sessionStorage.setItem(K,String(Date.now()))}catch(_){return}location.reload()},true)})();`;

const CHUNK_ERROR_PATTERNS = [
  "Failed to fetch dynamically imported module", // Chrome, Edge
  "error loading dynamically imported module", // Firefox
  "Importing a module script failed", // Safari
  "Unable to preload CSS", // Vite: не загрузился CSS куска
  "is not a valid JavaScript MIME type", // вместо куска пришёл HTML
];

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : typeof error === "string"
          ? error
          : "";
  return CHUNK_ERROR_PATTERNS.some((pattern) => message.includes(pattern));
}

/** Перезагружает страницу один раз. Возвращает true, если перезагрузка началась. */
export function reloadForStaleChunks(): boolean {
  if (typeof window === "undefined") return false;
  if (reloading) return true;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY)) || 0;
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Без sessionStorage нельзя защититься от круга: не перезагружаем сами.
    return false;
  }
  reloading = true;
  window.location.reload();
  return true;
}

export function isReloadingForStaleChunks(): boolean {
  return reloading;
}

declare global {
  interface Window {
    __ironkartaChunkReload?: boolean;
  }
}

/** Ловит ошибки загрузки кусков вне роутера: событие Vite и необработанные промисы. */
export function installChunkReload(): void {
  if (typeof window === "undefined" || window.__ironkartaChunkReload) return;
  window.__ironkartaChunkReload = true;
  // Vite шлёт его, когда не загрузился динамический импорт или его зависимости.
  // preventDefault не зовём: ошибка идёт дальше к экрану ошибки роутера,
  // и он показывает «Загружаем новую версию страницы…», пока идёт перезагрузка.
  window.addEventListener("vite:preloadError", (event) => {
    if (isChunkLoadError((event as Event & { payload?: unknown }).payload)) reloadForStaleChunks();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isChunkLoadError(event.reason)) reloadForStaleChunks();
  });
}
