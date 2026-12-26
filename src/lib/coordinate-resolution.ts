import centers from '@/data/country-centers.json';
export type Coordinates = { latitude: number; longitude: number };
export function validCoordinates(coords: Coordinates | null | undefined): coords is Coordinates {
  return Boolean(coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude) && Math.abs(coords.latitude) <= 90 && Math.abs(coords.longitude) <= 180);
}
function findCountry(country: string) {
  const normalized = country.trim().toLocaleLowerCase('ru');
  const aliases: Record<string, string> = { 'рф': 'RU', 'российская федерация': 'RU', 'сша': 'US', 'англия': 'GB', 'южная корея': 'KR', 'кыргызстан': 'KG' };
  const alias = aliases[normalized];
  return centers.find(c => alias ? c.code === alias : c.names.some(name => name && name.toLocaleLowerCase('ru') === normalized));
}
/** Столицы стран, которых нет в общем списке центров: «только страна» ставится в столицу (правила п. 5). */
const CAPITALS: Record<string, Coordinates> = {
  'южная осетия': { latitude: 42.2257, longitude: 43.9701 },
  'абхазия': { latitude: 43.0015, longitude: 41.0234 },
};
export function countryCenter(country: string): Coordinates | null {
  const capital = CAPITALS[country.trim().toLocaleLowerCase('ru')];
  if (capital) return capital;
  const center = findCountry(country);
  return center ? { latitude: center.latitude, longitude: center.longitude } : null;
}
/** ISO code for Google's country component («Испания» → ES); null for places without one, such as «Южная Осетия». */
export function countryCode(country: string): string | null {
  return findCountry(country)?.code ?? null;
}
/**
 * Город указан, но не найден: в Южной Осетии, России и Грузии точку в центр страны не ставим никогда
 * (центр Грузии или России за тысячи километров от правды). Остаётся без точки, решает модератор.
 */
export function noCountryFallback(country: string) {
  const normalized = country.trim().toLocaleLowerCase('ru');
  return normalized === 'южная осетия' || normalized === 'абхазия' || ['RU', 'GE'].includes(countryCode(country) ?? '');
}
export async function resolveCoordinates(country: string, lookup: () => Promise<Coordinates | null>, manual?: Coordinates, city?: string | null) {
  if (validCoordinates(manual)) return { coordinates: manual, source: 'manual' as const };
  try {
    const found = await lookup();
    if (validCoordinates(found)) return { coordinates: found, source: 'city' as const };
  } catch { /* Geocoding must not prevent country fallback. */ }
  if (city?.trim() && noCountryFallback(country)) return { coordinates: null, source: 'manual_required' as const };
  const center = countryCenter(country);
  return { coordinates: center, source: center ? 'country' as const : 'manual_required' as const };
}