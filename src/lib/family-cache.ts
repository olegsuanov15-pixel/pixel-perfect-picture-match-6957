// Only for publicDatabase() results. Never pass a request-scoped client.
let revision = 0;
export function invalidatePublicFamilies() {
  revision++;
}

export function publicFamilyReader<T>(
  read: (slug: string, skipCache: () => void) => Promise<T>,
  now = Date.now,
  capacity = 128,
) {
  const entries = new Map<string, { promise: Promise<T>; expires: number }>();
  let version = revision;
  return (slug: string): Promise<T> => {
    if (version !== revision) {
      entries.clear();
      version = revision;
    }
    const hit = entries.get(slug);
    if (hit && hit.expires > now()) return hit.promise;
    entries.delete(slug);
    if (entries.size >= capacity) {
      const oldest = entries.keys().next();
      if (!oldest.done) entries.delete(oldest.value);
    }
    const remove = () => {
      if (entries.get(slug) === entry) entries.delete(slug);
    };
    const entry = {
      expires: now() + 60_000,
      promise: Promise.resolve().then(() => read(slug, remove)),
    };
    entries.set(slug, entry);
    entry.promise.then(value => {
      if (value == null) remove();
    }, remove);
    return entry.promise;
  };
}
