import type { Map as MapLibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { countryLabel, countryStats, type CountryPoint, type CountryStat } from "@/lib/map-countries";

/** Ниже этого зума — общий вид: метки стран вместо кластеров и точек. */
export const COUNTRY_ZOOM = 3.5;
/** С этого зума метки стран начинают гаснуть (к COUNTRY_ZOOM погасли). */
const FADE_FROM = 3.1;
const SOURCE = "ik-countries-src";
const LAYER = "ik-countries";
const HEIGHT = 24;
/** Прозрачность по зуму; k = 0 — метки выключены. Слой всегда видим и разложен заранее, включение меняет только
 * paint-свойство: без перекладки символов (это дало бы тяжёлый кадр в конце интро). */
const opacity = (k: number) => ["interpolate", ["linear"], ["zoom"], FADE_FROM, k, COUNTRY_ZOOM, 0] as never;

/**
 * Метки стран «Испания 142» на общем виде карты: картинки на canvas шрифтом сайта на светлой подложке, WebGL-слой
 * symbol (без DOM). При приближении метки гаснут по зуму, а DOM-кластеры и точки проявляются (класс is-countries
 * на контейнере); на отдалении — обратно. Наложения скрывает карта, крупные страны в приоритете.
 * Клик по метке приближает карту к отметкам страны.
 */
export function createCountryMarks(map: MapLibreMap, options: { container: HTMLElement; onPick: (stat: CountryStat) => void }) {
  const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const font = () => getComputedStyle(options.container).fontFamily || "sans-serif";
  const images = new Set<string>();
  let stats: CountryStat[] = [];
  let enabled = false;
  let low = map.getZoom() < (FADE_FROM + COUNTRY_ZOOM) / 2;

  const image = (stat: CountryStat) => {
    const { name, count } = countryLabel(stat);
    const id = `ik-country:${name}|${count}`;
    if (images.has(id) && map.hasImage(id)) return id;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return null;
    const fontName = `500 12px ${font()}`;
    const fontCount = `700 12.5px ${font()}`;
    const head = name ? `${name} ` : "";
    context.font = fontName;
    const headWidth = context.measureText(head).width;
    context.font = fontCount;
    const countWidth = context.measureText(count).width;
    const pad = name ? 9 : 7;
    const width = Math.max(HEIGHT, Math.ceil(headWidth + countWidth + pad * 2));
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(HEIGHT * ratio);
    context.scale(ratio, ratio);
    context.beginPath();
    context.roundRect(0.5, 0.5, width - 1, HEIGHT - 1, HEIGHT / 2);
    context.fillStyle = "rgba(251,246,238,0.94)";
    context.fill();
    context.strokeStyle = "rgba(200,16,46,0.35)";
    context.lineWidth = 1;
    context.stroke();
    context.textBaseline = "middle";
    const left = (width - headWidth - countWidth) / 2;
    context.font = fontName;
    context.fillStyle = "#3e3024";
    context.fillText(head, left, HEIGHT / 2 + 0.5);
    context.font = fontCount;
    context.fillStyle = "#C8102E";
    context.fillText(count, left + headWidth, HEIGHT / 2 + 0.5);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    if (map.hasImage(id)) map.removeImage(id);
    map.addImage(id, { width: canvas.width, height: canvas.height, data: new Uint8Array(data.data.buffer) }, { pixelRatio: ratio });
    images.add(id);
    return id;
  };

  // Картинки меток рисуются порциями по кадрам (по 8): полсотни canvas за один кадр дали бы тяжёлый кадр при загрузке.
  let job = 0;
  const build = (list: CountryStat[]) => {
    cancelAnimationFrame(job);
    const imgs: (string | null)[] = [];
    const step = () => {
      for (let n = 0; n < 8 && imgs.length < list.length; n++) imgs.push(image(list[imgs.length]!));
      if (imgs.length < list.length) {
        job = requestAnimationFrame(step);
        return;
      }
      if (list !== stats) return;
      const features = list.flatMap((stat, index) => {
        const img = imgs[index];
        return img ? [{ type: "Feature" as const, properties: { img, i: index, count: stat.count }, geometry: { type: "Point" as const, coordinates: [stat.longitude, stat.latitude] } }] : [];
      });
      (map.getSource(SOURCE) as import("maplibre-gl").GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
    };
    job = requestAnimationFrame(step);
  };

  // Все метки в одной плитке: порядок размещения задаёт symbol-sort-key по всей карте, а не по плиткам.
  map.addSource(SOURCE, { type: "geojson", maxzoom: 0, data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: LAYER,
    type: "symbol",
    source: SOURCE,
    maxzoom: COUNTRY_ZOOM + 0.05,
    layout: {
      "icon-image": ["get", "img"],
      "icon-allow-overlap": false,
      "icon-padding": 2,
      // Меньший ключ размещается первым: страны с большим числом отметок не вытесняются мелкими.
      "symbol-sort-key": ["-", 0, ["get", "count"]],
    },
    paint: { "icon-opacity": opacity(0) },
  });

  const syncMarkers = () => options.container.classList.toggle("is-countries", enabled && low);
  const onZoom = () => {
    const next = map.getZoom() < (FADE_FROM + COUNTRY_ZOOM) / 2;
    if (next === low) return;
    low = next;
    syncMarkers();
  };
  const onClick = (event: MapLayerMouseEvent) => {
    if (!enabled || !low) return;
    const index = event.features?.[0]?.properties?.["i"];
    const stat = typeof index === "number" ? stats[index] : undefined;
    if (stat) options.onPick(stat);
  };
  const onEnter = () => {
    if (enabled && low) map.getCanvas().style.cursor = "pointer";
  };
  const onLeave = () => {
    map.getCanvas().style.cursor = "";
  };
  map.on("zoom", onZoom);
  map.on("click", LAYER, onClick);
  map.on("mouseenter", LAYER, onEnter);
  map.on("mouseleave", LAYER, onLeave);

  return {
    /** Пересчитать метки по текущим отметкам карты. */
    update(points: ReadonlyArray<CountryPoint>) {
      stats = countryStats(points);
      build(stats);
    },
    /** Выключены во время интро и пока выбран путь фамилии: тогда на любом зуме обычные точки. */
    setEnabled(next: boolean) {
      enabled = next;
      low = map.getZoom() < (FADE_FROM + COUNTRY_ZOOM) / 2;
      if (map.getLayer(LAYER)) {
        map.setPaintProperty(LAYER, "icon-opacity-transition", { duration: 400, delay: 0 });
        map.setPaintProperty(LAYER, "icon-opacity", opacity(next ? 1 : 0));
      }
      if (!next) map.getCanvas().style.cursor = "";
      syncMarkers();
    },
    remove() {
      cancelAnimationFrame(job);
      map.off("zoom", onZoom);
      map.off("click", LAYER, onClick);
      map.off("mouseenter", LAYER, onEnter);
      map.off("mouseleave", LAYER, onLeave);
      options.container.classList.remove("is-countries");
      try {
        if (map.getLayer(LAYER)) map.removeLayer(LAYER);
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
        for (const id of images) if (map.hasImage(id)) map.removeImage(id);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}

export type CountryMarks = ReturnType<typeof createCountryMarks>;
