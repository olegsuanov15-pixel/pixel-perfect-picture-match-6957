import { useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";

export type BookmarkKind = "surname" | "village";
export type SavedBookmark = { kind: BookmarkKind; slug: string; title: string };

const storageKey = "ironkarta-bookmarks";
let cache: SavedBookmark[] = [];
const listeners = new Set<() => void>();

function read(): SavedBookmark[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedBookmark =>
        Boolean(item) &&
        typeof item === "object" &&
        (item.kind === "surname" || item.kind === "village") &&
        typeof item.slug === "string" &&
        typeof item.title === "string",
    );
  } catch {
    return [];
  }
}

function emit(next: SavedBookmark[]) {
  cache = next;
  localStorage.setItem(storageKey, JSON.stringify(next));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot() {
  return cache;
}

if (typeof window !== "undefined") cache = read();

export function sameBookmark(item: SavedBookmark, target: SavedBookmark) {
  return item.kind === target.kind && item.slug === target.slug;
}

export function BookmarkButton({ kind, slug, title }: SavedBookmark) {
  const items = useSyncExternalStore(subscribe, snapshot, () => []);
  const saved = items.some((item) => sameBookmark(item, { kind, slug, title }));
  return (
    <Button
      variant="ghost"
      size="icon"
      className={`hero-bookmark ${saved ? "is-saved" : ""}`}
      aria-pressed={saved}
      aria-label={saved ? "Убрать из избранного" : "В избранное"}
      title={saved ? "В избранном" : "В избранное"}
      onClick={() => {
        const current = read();
        emit(
          saved
            ? current.filter((item) => !sameBookmark(item, { kind, slug, title }))
            : [...current.filter((item) => !sameBookmark(item, { kind, slug, title })), { kind, slug, title }],
        );
      }}
    >
      <Bookmark fill={saved ? "currentColor" : "none"} />
    </Button>
  );
}

export function BookmarksPanel() {
  const items = useSyncExternalStore(subscribe, snapshot, () => []);
  if (!items.length) return null;
  return (
    <section className="mt-8" aria-label="Избранное">
      <h2 className="!mt-0">Избранное</h2>
      <p className="text-sm text-muted-foreground">Сохранено в этом браузере.</p>
      <div className="app-list">
        {items.map((item) =>
          item.kind === "surname" ? (
            <Link key={`${item.kind}-${item.slug}`} className="app-list-row" to="/surname/$slug" params={{ slug: item.slug }}>
              <span className="list-copy">
                <strong>{item.title}</strong>
                <small>Фамилия</small>
              </span>
            </Link>
          ) : (
            <Link key={`${item.kind}-${item.slug}`} className="app-list-row" to="/village/$slug" params={{ slug: item.slug }}>
              <span className="list-copy">
                <strong>{item.title}</strong>
                <small>Селение</small>
              </span>
            </Link>
          ),
        )}
      </div>
    </section>
  );
}
