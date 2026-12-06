// Обычная сборка без @lovable.dev/vite-tanstack-config, чтобы сайт собирался вне Lovable.
// Порядок плагинов и настройки повторяют то, что делал конфиг Lovable.
// Хостинг выбирается через Nitro: на Vercel пресет "vercel" включается сам
// (Vercel ставит переменную VERCEL), локально собирается обычный Node-сервер.
// Пресет можно задать вручную переменной NITRO_PRESET.
import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => {
  // Карточки «Моя линия» и «Возможное родство» на тестовых данных: только локально и в превью Vercel,
  // в рабочей сборке (VERCEL_ENV=production) их нет совсем — таблиц для них пока нет.
  // LINEAGE_DEMO=0 — локально посмотреть страницу как на проде, без тестовых данных.
  process.env["VITE_LINEAGE_DEMO"] =
    process.env["LINEAGE_DEMO"] !== "0" &&
    (command === "serve" || process.env["VERCEL_ENV"] === "preview")
      ? "1"
      : "";
  // Переменные VITE_* вшиваются в сборку и доступны и в браузере, и на сервере.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const define = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
  );

  const preset = process.env["NITRO_PRESET"] ?? (process.env["VERCEL"] ? "vercel" : "node-server");

  return {
    define,
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
        // Серверная точка входа с обёрткой ошибок SSR — src/server.ts.
        server: { entry: "server" },
      }),
      ...(command === "build" ? [nitro({ preset })] : []),
      viteReact(),
    ],
  };
});
