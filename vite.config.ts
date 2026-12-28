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
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Версия в именах файлов сборки (assets/index-v2-XXXX.js). Поднять число, если у посетителей
// в кэше застряли старые ответы на файлы с прежними именами: тогда все имена сменятся.
// v2: 2026-12-07, браузеры закэшировали на год 404 на participant-query-DMELpeD5.js.
const ASSET_VERSION = "v2";

// Nitro ставит годовой кэш на весь путь /assets/ до проверки, есть ли файл, и 404 на
// отсутствующий файл тоже кэшировался на год. Переписываем маршруты Vercel: годовой кэш только
// найденным файлам (фаза hit), отсутствующий файл из /assets/: 404 с no-store.
async function fixVercelAssetCaching(outputDir: string) {
  const file = join(outputDir, "config.json");
  const config = JSON.parse(await readFile(file, "utf8")) as { routes: Record<string, unknown>[] };
  const isAssetsHeaderRoute = (route: Record<string, unknown>) =>
    typeof route["src"] === "string" && String(route["src"]).includes("/assets/") && "headers" in route && !("dest" in route);
  const routes = config.routes.filter((route) => !isAssetsHeaderRoute(route));
  const filesystem = routes.findIndex((route) => route["handle"] === "filesystem");
  if (filesystem < 0) throw new Error("vercel config.json: нет handle: filesystem");
  routes.splice(filesystem + 1, 0, {
    src: "^/assets/(.*)$",
    status: 404,
    headers: { "cache-control": "no-store" },
  });
  routes.push(
    { handle: "hit" },
    { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
  );
  config.routes = routes;
  await writeFile(file, JSON.stringify(config, null, 2));
}

// Двоичный файл как строка base64 в серверной сборке (`import x from "./file.wasm?base64"`): модуль
// отрисовки картинок превью (src/lib/og-image.server.ts). Обычный ?inline для .wasm Vite не делает.
const base64Import = {
  name: "ironkarta-base64-import",
  enforce: "pre" as const,
  async load(id: string) {
    if (!id.endsWith("?base64")) return null;
    const data = await readFile(id.slice(0, -"?base64".length));
    return `export default ${JSON.stringify(data.toString("base64"))};`;
  },
};

export default defineConfig(({ command, mode }) => {
  // Переменные VITE_* вшиваются в сборку и доступны и в браузере, и на сервере.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const define = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
  );

  const preset = process.env["NITRO_PRESET"] ?? (process.env["VERCEL"] ? "vercel" : "node-server");

  return {
    define,
    css: { transformer: "lightningcss" },
    // Имена картинок и CSS должны совпадать в браузерной и серверной сборке: сервер подставляет
    // их в HTML, а файлы лежат из браузерной. Поэтому assetFileNames общий для всех сборок.
    build: {
      rolldownOptions: {
        output: { assetFileNames: `assets/[name]-${ASSET_VERSION}-[hash][extname]` },
      },
    },
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              entryFileNames: `assets/[name]-${ASSET_VERSION}-[hash].js`,
              chunkFileNames: `assets/[name]-${ASSET_VERSION}-[hash].js`,
              assetFileNames: `assets/[name]-${ASSET_VERSION}-[hash][extname]`,
            },
          },
        },
      },
      ssr: {
        build: {
          rolldownOptions: {
            output: { assetFileNames: `assets/[name]-${ASSET_VERSION}-[hash][extname]` },
          },
        },
      },
    },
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
      base64Import,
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
      ...(command === "build" ? [
            nitro({
              preset,
              // Функции рядом с базой Supabase (eu-central-1, Франкфурт): иначе каждый запрос идёт через океан.
              vercel: { functions: { regions: ["fra1"] } },
            }),
          ] : []),
      viteReact(),
      // После Nitro: config.json для Vercel он пишет в самом конце сборки.
      ...(command === "build" && preset.startsWith("vercel")
        ? [
            {
              name: "ironkarta-vercel-assets-cache",
              buildApp: {
                order: "post" as const,
                handler: () => fixVercelAssetCaching(`${process.cwd()}/.vercel/output`),
              },
            },
          ]
        : []),
    ],
  };
});
