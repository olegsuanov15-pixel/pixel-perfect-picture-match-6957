import borders from "@/data/ossetia-borders.json";
import { placeKey } from "@/lib/villages";
import type { MapFocus } from "@/lib/map-geo";

type Place = { name: string; latitude: number; longitude: number };

// Settlement centers used to place pins. Names match catalog spellings.
const places: Place[] = [
  { name: "Владикавказ", latitude: 43.0367, longitude: 44.6678 },
  { name: "Беслан", latitude: 43.1917, longitude: 44.5436 },
  { name: "Алагир", latitude: 43.0417, longitude: 44.2222 },
  { name: "Ардон", latitude: 43.1758, longitude: 44.2953 },
  { name: "Дигора", latitude: 43.1567, longitude: 44.155 },
  { name: "Моздок", latitude: 43.7436, longitude: 44.6519 },
  { name: "Чикола", latitude: 43.191, longitude: 43.921 },
  { name: "Гизель", latitude: 43.048, longitude: 44.568 },
  { name: "Ногир", latitude: 43.078, longitude: 44.633 },
  { name: "Михайловское", latitude: 43.098, longitude: 44.612 },
  { name: "Октябрьское", latitude: 43.062, longitude: 44.742 },
  { name: "Архон", latitude: 43.116, longitude: 44.37 },
  { name: "Дзуарикау", latitude: 42.97, longitude: 44.4 },
  { name: "Фиагдон", latitude: 42.833, longitude: 44.306 },
  { name: "Кармадон", latitude: 42.835, longitude: 44.487 },
  { name: "Мизур", latitude: 42.852, longitude: 43.996 },
  { name: "Бурон", latitude: 42.793, longitude: 43.938 },
  { name: "Зарамаг", latitude: 42.694, longitude: 43.96 },
  { name: "Тли", latitude: 42.6658, longitude: 43.8919 },
  { name: "Цхинвал", latitude: 42.2257, longitude: 43.9701 },
  { name: "Цхинвали", latitude: 42.2257, longitude: 43.9701 },
  { name: "Дзау", latitude: 42.399, longitude: 43.924 },
  { name: "Квайса", latitude: 42.532, longitude: 43.638 },
];

const abkhaziaRing = borders.features.find((feature) => feature.properties.name === "Абхазия")?.geometry.coordinates[0] ?? [];

export function inAbkhazia(latitude: number, longitude: number) {
  let inside = false;
  for (let index = 0, previous = abkhaziaRing.length - 1; index < abkhaziaRing.length; previous = index++) {
    const current = abkhaziaRing[index];
    const before = abkhaziaRing[previous];
    if (!current || !before) continue;
    const xi = current[0];
    const yi = current[1];
    const xj = before[0];
    const yj = before[1];
    if (xi == null || yi == null || xj == null || yj == null || yi === yj) continue;
    const crosses = yi > latitude !== yj > latitude && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

const byName = new Map(places.map((place) => [placeKey(place.name), place]));

export function villageCenter(name: string) {
  const place = byName.get(placeKey(name));
  return place ? { latitude: place.latitude, longitude: place.longitude } : null;
}

export const ossetiaFocus: MapFocus = { latitude: 43.02, longitude: 42.9, spanLat: 2.55, spanLon: 6.3 };

export function placeFocus(latitude: number, longitude: number): MapFocus {
  return { latitude, longitude, spanLat: 0.36, spanLon: 0.48 };
}
