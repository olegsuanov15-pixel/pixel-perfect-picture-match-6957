import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { isChunkLoadError } from "@/lib/chunk-reload";
import { ChunkReloadNotice } from "./chunk-reload-notice";
import { SESSION_EXPIRED, userMessage } from "@/lib/session";
import { loginRedirect } from "@/lib/auth-flow";
export function DataError(props: ErrorComponentProps) {
  if (isChunkLoadError(props.error)) return <ChunkReloadNotice />;
  return <DataLoadError {...props} />;
}
function DataLoadError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const queryReset = useQueryErrorResetBoundary();
  const message = userMessage(error, "База временно недоступна. Попробуйте ещё раз.");
  if (message === SESSION_EXPIRED) {
    const target = loginRedirect(typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`);
    return (
      <main className="page-main prose-page">
        <h1>{SESSION_EXPIRED}</h1>
        <p>После входа вернём вас на эту страницу.</p>
        <Button asChild>
          <Link to={target.to} search={{ ...target.search, expired: true }}>Войти</Link>
        </Button>
      </main>
    );
  }
  return (
    <main className="page-main prose-page">
      <h1>Не удалось загрузить данные</h1>
      <p role="alert">{message}</p>
      <Button
        onClick={() => {
          queryReset.reset();
          router.invalidate();
          reset();
        }}
      >
        Попробовать снова
      </Button>
    </main>
  );
}
export function DataNotFound(props: { data?: unknown } = {}) {
  const choices = (props.data as { choices?: { name: string; slug: string }[] } | undefined)?.choices;
  if (choices?.length) return <SpellingChoice choices={choices} />;
  return (
    <main className="page-main prose-page">
      <h1>Фамилия не найдена</h1>
      <p>Этой фамилии пока нет в каталоге.</p>
      <Link to="/search" className="text-link">
        Вернуться к поиску
      </Link>
    </main>
  );
}

/** Адрес с написанием, которое есть у нескольких фамилий: какую открыть, решает человек. */
export function SpellingChoice({ choices }: { choices: { name: string; slug: string }[] }) {
  return (
    <main className="page-main prose-page">
      <h1>Какую фамилию открыть?</h1>
      <p>Это написание есть у нескольких фамилий. Выберите свою:</p>
      <ul className="spelling-choice">
        {choices.map((family) => (
          <li key={family.slug}>
            <Link to="/surname/$slug" params={{ slug: family.slug }} className="text-link">
              {family.name}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
