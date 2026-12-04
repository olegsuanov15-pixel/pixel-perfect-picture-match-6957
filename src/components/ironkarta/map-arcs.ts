import type { Map as MapLibreMap } from "maplibre-gl";

export type LngLat = { latitude: number; longitude: number };

const RAD = Math.PI / 180;

/**
 * Дуга большого круга от a до b. Долготы идут без скачка через 180°, чтобы линия к Америке не обрывалась
 * и не перечёркивала всю карту.
 */
export function greatCircle(a: LngLat, b: LngLat, segments = 64): [number, number][] {
  const [φ1, λ1, φ2, λ2] = [a.latitude * RAD, a.longitude * RAD, b.latitude * RAD, b.longitude * RAD];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (!Number.isFinite(d) || d < 1e-6) return [[a.longitude, a.latitude], [b.longitude, b.latitude]];
  const line: [number, number][] = [];
  let previous = a.longitude;
  for (let index = 0; index <= segments; index++) {
    const f = index / segments;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    let lon = Math.atan2(y, x) / RAD;
    while (lon - previous > 180) lon -= 360;
    while (lon - previous < -180) lon += 360;
    previous = lon;
    line.push([lon, Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD]);
  }
  return line;
}

/** Уникальные места (с точностью ~100 м), кроме самой точки отправления. */
export function uniquePlaces(points: ReadonlyArray<LngLat>, origin?: LngLat) {
  const key = (point: LngLat) => `${point.latitude.toFixed(3)}|${point.longitude.toFixed(3)}`;
  const seen = new Set(origin ? [key(origin)] : []);
  const places: LngLat[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || seen.has(key(point))) continue;
    seen.add(key(point));
    places.push({ latitude: point.latitude, longitude: point.longitude });
  }
  return places;
}

/** Рамка вокруг всех дуг (с развёрнутыми долготами): [[запад, юг], [восток, север]]. */
export function arcsBounds(lines: ReadonlyArray<ReadonlyArray<[number, number]>>, origin: LngLat): [[number, number], [number, number]] {
  let [west, south, east, north] = [origin.longitude, origin.latitude, origin.longitude, origin.latitude];
  for (const line of lines) {
    for (const [lon, lat] of line) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  return [[west, Math.max(-80, south)], [east, Math.min(82, north)]];
}

/** Делит дуги (отсортированные по длине) на группы: одна группа — один слой с общей прорисовкой. */
export function arcGroups(count: number, groups: number) {
  const size = Math.max(1, Math.ceil(count / Math.max(1, groups)));
  return Array.from({ length: count }, (_, index) => Math.floor(index / size));
}

const CLEAR = "rgba(0,0,0,0)";

function gradientAt(color: string, progress: number) {
  if (progress >= 0.999) return ["interpolate", ["linear"], ["line-progress"], 0, color, 1, color];
  if (progress <= 0.001) return ["interpolate", ["linear"], ["line-progress"], 0, CLEAR, 1, CLEAR];
  return ["step", ["line-progress"], color, progress, CLEAR];
}

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export type ArcOptions = {
  id: string;
  origin: LngLat;
  destinations: ReadonlyArray<LngLat>;
  color: string;
  width: number;
  opacity: number;
  /** Прорисовка одной дуги. */
  duration: number;
  /** Сдвиг между соседними группами дуг. */
  stagger: number;
  groups?: number;
  /** Сразу нарисованы (prefers-reduced-motion). */
  instant?: boolean;
  /**
   * draw — дуга прорисовывается от начала к концу (line-gradient); fade — группы дуг по очереди проявляются
   * прозрачностью силами самого MapLibre, без JS на каждом кадре (для сотен дуг в интро).
   */
  mode?: "draw" | "fade";
  /** Точек на дугу (по умолчанию 64). */
  segments?: number;
  /** Слой, под который положить дуги. */
  before?: string;
  /** false — слои создаются сразу (тяжёлый кадр лучше отдать неподвижной карте), прорисовка по start(). */
  autostart?: boolean;
  /** Слои скрыты до start(): источник не нарезается на плитки, пока камера летит (интро). */
  hiddenUntilStart?: boolean;
  /** Выше этого зума плитки дуг не нарезаются заново, а растягиваются (без упрощения линий). */
  maxzoom?: number;
};

/**
 * Дуги из одной точки во все места: WebGL-слои line с line-gradient. Прорисовка двигает только границу градиента
 * (setPaintProperty), геометрия не пересчитывается и в воркер не уходит, поэтому кадры остаются лёгкими.
 */
export function drawArcs(map: MapLibreMap, options: ArcOptions) {
  const lines = options.destinations
    .map((destination) => greatCircle(options.origin, destination, options.segments))
    .sort((a, b) => a.length - b.length || Math.abs(a[a.length - 1]![0] - a[0]![0]) - Math.abs(b[b.length - 1]![0] - b[0]![0]));
  const groupOf = arcGroups(lines.length, options.groups ?? 12);
  const groupCount = lines.length ? Math.max(...groupOf) + 1 : 0;
  const sourceId = `${options.id}-src`;
  const layerIds = Array.from({ length: groupCount }, (_, group) => `${options.id}-${group}`);
  let frame = 0;
  let removed = false;

  map.addSource(sourceId, {
    type: "geojson",
    lineMetrics: options.mode !== "fade",
    ...(options.maxzoom === undefined ? {} : { maxzoom: options.maxzoom, tolerance: 0 }),
    data: {
      type: "FeatureCollection",
      features: lines.map((coordinates, index) => ({ type: "Feature", properties: { group: groupOf[index] ?? 0 }, geometry: { type: "LineString", coordinates } })),
    },
  });
  const before = options.before && map.getLayer(options.before) ? options.before : undefined;
  layerIds.forEach((layerId, group) => {
    map.addLayer(
      {
        id: layerId,
        type: "line",
        source: sourceId,
        filter: ["==", ["get", "group"], group],
        layout: { "line-cap": "round", "line-join": "round", visibility: options.hiddenUntilStart ? "none" : "visible" },
        paint: {
          "line-width": options.width,
          "line-opacity": options.mode === "fade" && !options.instant ? 0 : options.opacity,
          "line-opacity-transition": { duration: 0, delay: 0 },
          ...(options.mode === "fade" ? { "line-color": options.color } : { "line-gradient": gradientAt(options.color, options.instant ? 1 : 0) as never }),
        },
      },
      before,
    );
  });

  let begin: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    begin = resolve;
  });
  if (options.autostart !== false) begin();
  const done = new Promise<void>((resolve) => {
    if (options.instant || !groupCount) {
      resolve();
      return;
    }
    void started.then(() => run(resolve));
  });
  function run(resolve: () => void) {
    if (options.mode === "fade") {
      layerIds.forEach((layerId, group) => {
        if (!map.getLayer(layerId)) return;
        map.setPaintProperty(layerId, "line-opacity-transition", { duration: options.duration, delay: Math.round(group * options.stagger) });
        map.setPaintProperty(layerId, "line-opacity", options.opacity);
      });
      const timer = window.setTimeout(resolve, options.duration + options.stagger * Math.max(0, groupCount - 1));
      frame = -timer;
      return;
    }
    const last = layerIds.map(() => 0);
    const start = performance.now();
    const tick = (now: number) => {
      if (removed) return resolve();
      let finished = true;
      layerIds.forEach((layerId, group) => {
        const raw = (now - start - group * options.stagger) / options.duration;
        const progress = easeInOutSine(Math.min(1, Math.max(0, raw)));
        if (raw < 1) finished = false;
        // Граница сдвигается не мельче ~0,5 % длины: меньше обновлений стиля, глазом не видно.
        if (Math.abs(progress - last[group]!) < 0.005 && progress < 1) return;
        last[group] = progress;
        map.setPaintProperty(layerId, "line-gradient", gradientAt(options.color, progress));
      });
      if (finished) resolve();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  let revealed = !options.hiddenUntilStart;
  function reveal() {
    if (revealed) return;
    revealed = true;
    for (const layerId of layerIds) if (map.getLayer(layerId)) map.setLayoutProperty(layerId, "visibility", "visible");
  }

  return {
    lines,
    done,
    /** Включить слои (ещё прозрачные): источник нарезается сейчас, а не в момент прорисовки. */
    reveal,
    start: () => {
      reveal();
      begin();
    },
    /** Плавно погасить (WebGL-переход прозрачности). */
    fadeOut(ms: number) {
      if (removed) return;
      for (const layerId of layerIds) {
        if (!map.getLayer(layerId)) continue;
        map.setPaintProperty(layerId, "line-opacity-transition", { duration: ms, delay: 0 });
        map.setPaintProperty(layerId, "line-opacity", 0);
      }
    },
    remove() {
      if (removed) return;
      removed = true;
      if (frame < 0) window.clearTimeout(-frame);
      else cancelAnimationFrame(frame);
      try {
        for (const layerId of layerIds) if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}

export type ArcSet = ReturnType<typeof drawArcs>;
