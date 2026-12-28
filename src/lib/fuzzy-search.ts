/**
 * Подсказка при опечатке в поиске («Суаноы» → Суановы, «Тлии» → Тли): только когда точного совпадения нет.
 * Это подсказка человеку, а не склейка фамилий: написания в базе не трогаются (правила, п. 2).
 */
const norm = (value: string) => value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/ӕ/g, "æ").replace(/\s+/g, " ");

/** Расстояние Дамерау–Левенштейна (перестановка соседних букв считается одной ошибкой). */
export function editDistance(a: string, b: string) {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}

/** Сколько ошибок прощаем: короткому слову одну, длинному две. */
const allowed = (length: number) => (length < 3 ? 0 : length <= 5 ? 1 : 2);

/**
 * Насколько запрос похож на название: целиком или на его начало той же длины (человек ещё печатает).
 * null — не похоже.
 */
export function typoScore(query: string, name: string): number | null {
  const q = norm(query);
  const n = norm(name);
  const limit = allowed(q.length);
  if (!limit || !n) return null;
  let best = editDistance(q, n);
  for (const len of [q.length - 1, q.length, q.length + 1]) {
    if (len > 0 && len < n.length) best = Math.min(best, editDistance(q, n.slice(0, len)) + 0.5);
  }
  return best <= limit ? best : null;
}

/** До max похожих по написанию: сначала меньше ошибок, при равенстве короче название. */
export function typoMatches<T>(query: string, items: readonly T[], names: (item: T) => readonly string[], max = 5): T[] {
  if (allowed(norm(query).length) === 0) return [];
  const scored: { item: T; score: number; length: number }[] = [];
  for (const item of items) {
    let score: number | null = null;
    for (const name of names(item)) {
      const s = typoScore(query, name);
      if (s != null && (score == null || s < score)) score = s;
    }
    if (score != null) scored.push({ item, score, length: names(item)[0]?.length ?? 0 });
  }
  return scored.sort((a, b) => a.score - b.score || a.length - b.length).slice(0, max).map((entry) => entry.item);
}
