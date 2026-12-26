import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ParticipantContext } from "@/hooks/use-participant";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { onSessionExpired, SESSION_EXPIRED } from "@/lib/session";
import { loginRedirect } from "@/lib/auth-flow";

import appCss from "../styles.css?url";
import { SiteHeader, SiteFooter,BottomNavigation } from "@/components/ironkarta/site-shell";
import { PlaceQuestion } from "@/components/ironkarta/place-question";
import panorama from "@/assets/caucasus-panorama.webp";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { installChunkReload, isChunkLoadError, STALE_ASSET_GUARD_SCRIPT } from "@/lib/chunk-reload";
import { ChunkReloadNotice } from "@/components/ironkarta/chunk-reload-notice";

// Старая вкладка после выкладки: не загрузился кусок сборки, один раз перезагружаем.
installChunkReload();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Страница не найдена</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Страница не существует или была перемещена.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            На главную
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent(props: ErrorComponentProps) {
  if (isChunkLoadError(props.error)) return <ChunkReloadNotice />;
  return <PageLoadError {...props} />;
}

function PageLoadError({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Не удалось загрузить страницу
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Попробуйте обновить страницу или вернуться на главную.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Повторить
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            На главную
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Иронкарта · свои по всему миру" },
      {
        name: "description",
        content: "Карта осетинских фамилий и истории, которые нас объединяют.",
      },
      { property: "og:title", content: "Иронкарта · свои по всему миру" },
      {
        property: "og:description",
        content: "Карта осетинских фамилий и истории, которые нас объединяют.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Стиль и плитки карты главной: соединение с сервером открывается сразу, а не после загрузки MapLibre.
      { rel: "preconnect", href: "https://tiles.openfreemap.org", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <head>
        {/* До файлов сборки: старый HTML из кэша без своих файлов перезагружается один раз. */}
        <script dangerouslySetInnerHTML={{ __html: STALE_ASSET_GUARD_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setReady(true);
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        void router.invalidate();
        if (event !== 'SIGNED_OUT') void queryClient.invalidateQueries();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient, router]);
  // Токен не обновился: на закрытой странице сразу вход с возвратом сюда, на открытой уведомление с кнопкой входа.
  useEffect(() => {
    const stop = onSessionExpired(() => {
    const here = `${window.location.pathname}${window.location.search}`;
    const target = loginRedirect(here);
    if (/^\/(profile|messages|my-line|admin|moderation)(\/|$)/.test(window.location.pathname)) {
      void router.navigate({ ...target, search: { ...target.search, expired: true }, replace: true });
    } else {
      toast(SESSION_EXPIRED, { id: "session-expired", action: { label: "Войти", onClick: () => void router.navigate(target) } });
    }
    });
    return () => { stop(); };
  }, [router]);

  return (
    <QueryClientProvider client={queryClient}>
      <ParticipantContext.Provider value={{user,ready}}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <div className="site-shell">
        <img
          src={panorama}
          className="mountain-scene"
          alt="Горы Кавказа и осетинская башня"
          width={1920}
          height={640}
        />
        <SiteHeader />
        <PlaceQuestion />
        <Outlet />
        <SiteFooter />
        <BottomNavigation />
      </div>
      <Toaster />
      </ParticipantContext.Provider>
    </QueryClientProvider>
  );
}
