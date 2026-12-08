/**
 * Все строки выборки страницами по 1000: PostgREST отдаёт не больше 1000 строк за раз и молча обрезает
 * остальное (одобренных связей уже больше 900). Ошибка любой страницы возвращается как ошибка выборки.
 */
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const response = await page(from, from + 999);
    if (response.error) return { data: rows, error: response.error };
    rows.push(...(response.data ?? []));
    if ((response.data ?? []).length < 1000) return { data: rows, error: null };
  }
}
