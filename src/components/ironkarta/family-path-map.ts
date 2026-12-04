import type { Map as MapLibreMap, PaddingOptions } from "maplibre-gl";
import type { FamilyPath } from "@/lib/family-path";
import { arcsBounds, drawArcs, greatCircle, type ArcSet } from "./map-arcs";

const FLY_MS = 2000;
const PULSE_MS = 700;
const ARC_MS = 1500;
const ARC_STAGGER = 90;
const FIT_MS = 2000;
const VILLAGE_ZOOM = 8;

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/**
 * «Путь фамилии»: камера летит к родовому селению, точка пульсирует, из селения по большому кругу
 * прорисовываются дуги ко всем местам отметок, камера отъезжает так, чтобы были видны селение и все места.
 * Возвращает функцию, которая убирает дуги и точки селений (сброс фамилии).
 */
export function runFamilyPath({
  map,
  maplibre,
  path,
  accent,
  padding,
  reduce,
}: {
  map: MapLibreMap;
  maplibre: typeof import("maplibre-gl");
  path: FamilyPath;
  accent: string;
  /** Отступы под поиск и нижнюю карточку. */
  padding: () => PaddingOptions;
  reduce: boolean;
}) {
  let stopped = false;
  let userMoved = false;
  let arcs: ArcSet | null = null;
  const timers: number[] = [];
  const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)));

  const origins = path.origins.map((place, index) => {
    const element = document.createElement("div");
    element.className = `ik-path-origin${index === 0 ? " is-first" : ""}`;
    element.setAttribute("aria-hidden", "true");
    return { element, marker: new maplibre.Marker({ element, anchor: "center" }).setLngLat([place.longitude, place.latitude]).addTo(map) };
  });

  // Любое движение карты пользователем отменяет оставшиеся перелёты; дуги дорисовываются как есть.
  const onUser = (event: { originalEvent?: unknown }) => {
    if (event.originalEvent) userMoved = true;
  };
  map.on("movestart", onUser);

  const finalCamera = () => {
    const lines = arcs?.lines ?? path.destinations.map((place) => greatCircle(path.origin, place));
    const pad = padding();
    if (!lines.length) return { center: [path.origin.longitude, path.origin.latitude] as [number, number], zoom: VILLAGE_ZOOM, padding: pad };
    // Отступы под поиск и карточку MapLibre прибавляет сам (padding карты), здесь только поле вокруг дуг.
    map.setPadding(pad);
    const bounds = arcsBounds(lines, path.origin);
    const margin = window.innerWidth <= 640 ? 32 : 56;
    const camera = map.cameraForBounds(bounds, { padding: margin, maxZoom: 7.5 }) ?? map.cameraForBounds(bounds, { padding: 8, maxZoom: 7.5 });
    return camera?.center && camera.zoom !== undefined ? { center: camera.center, zoom: Math.max(1.2, camera.zoom), padding: pad } : null;
  };

  const drawAll = (instant: boolean) => {
    if (!path.destinations.length) return;
    arcs = drawArcs(map, {
      id: "ik-family-arcs",
      origin: path.origin,
      destinations: path.destinations,
      color: accent,
      width: 1.8,
      opacity: 0.85,
      duration: ARC_MS,
      stagger: ARC_STAGGER,
      groups: Math.min(12, path.destinations.length),
      instant,
      autostart: false,
    });
  };

  map.stop();
  performance.mark("ik-path-start");
  if (reduce) {
    drawAll(true);
    const end = finalCamera();
    if (end) map.jumpTo(end);
    performance.mark("ik-path-end");
  } else {
    // Слои дуг создаются сейчас, пока карта неподвижна, и ждут прорисовки прозрачными.
    drawAll(false);
    void (async () => {
      // 1. Перелёт к селению (или к Владикавказу).
      map.flyTo({ center: [path.origin.longitude, path.origin.latitude], zoom: VILLAGE_ZOOM, padding: padding(), duration: FLY_MS, easing: easeInOutSine, essential: true });
      await wait(FLY_MS);
      if (stopped) return;
      // 2. Точка селения один раз пульсирует.
      for (const origin of origins) origin.element.classList.add("is-pulsing");
      await wait(PULSE_MS);
      if (stopped) return;
      // 3. Дуги прорисовываются, камера одновременно отъезжает к общему виду пути.
      (arcs as ArcSet | null)?.start();
      const end = finalCamera();
      if (end && !userMoved) map.easeTo({ ...end, duration: FIT_MS, easing: easeInOutSine, essential: true });
      await Promise.all([(arcs as ArcSet | null)?.done, wait(FIT_MS)]);
      if (!stopped) performance.mark("ik-path-end");
    })();
  }

  return () => {
    stopped = true;
    for (const id of timers) window.clearTimeout(id);
    map.off("movestart", onUser);
    arcs?.remove();
    for (const origin of origins) origin.marker.remove();
  };
}
