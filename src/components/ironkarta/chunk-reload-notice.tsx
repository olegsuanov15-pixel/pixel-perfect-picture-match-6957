import { useEffect, useState } from "react";
import { reloadForStaleChunks } from "@/lib/chunk-reload";

/** Показывается вместо ошибки, когда не загрузился кусок старой сборки. */
export function ChunkReloadNotice() {
  const [reloading, setReloading] = useState(true);
  useEffect(() => {
    setReloading(reloadForStaleChunks());
  }, []);
  return (
    <main className="page-main prose-page" role="status">
      <h1>Сайт обновился</h1>
      <p>
        {reloading
          ? "Загружаем новую версию страницы…"
          : "Обновите страницу, чтобы открыть новую версию сайта."}
      </p>
      {!reloading && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Обновить страницу
        </button>
      )}
    </main>
  );
}
