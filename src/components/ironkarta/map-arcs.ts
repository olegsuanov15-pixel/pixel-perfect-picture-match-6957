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

/** Место назначения дуги; weight — сколько отметок в этом месте (толщина дуги). */
export type ArcPlace = LngLat & { weight?: number };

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

/** Цвета флага Осетии сверху вниз: белый у Осетии, красный в середине, жёлтый у места. */
export const FLAG = { white: "#FFFFFF", red: "#C8102E", yellow: "#F2B705" } as const;

const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(alpha * 1000) / 1000})`;
};
const solid = (color: string) => ["interpolate", ["linear"], ["line-progress"], 0, color, 1, color];

type ArcLayer = "glow" | "shade" | "line";
const ARC_LAYERS: ArcLayer[] = ["glow", "shade", "line"];

/**
 * Градиент слоя, прорисованный до доли progress длины (дальше прозрачно), с общей прозрачностью alpha (угасание).
 * line — белый → красный → жёлтый; shade — тёмная подложка 0,15; glow — красное свечение 0,28.
 */
function gradientAt(kind: ArcLayer, progress: number, alpha = 1) {
  if (progress <= 0.001 || alpha <= 0.001) return solid(CLEAR);
  const full =
    kind === "line"
      ? ["interpolate", ["linear"], ["line-progress"], 0, rgba(FLAG.white, alpha), 0.5, rgba(FLAG.red, alpha), 1, rgba(FLAG.yellow, alpha)]
      : solid(kind === "shade" ? `rgba(0,0,0,${0.15 * alpha})` : `rgba(200,16,46,${0.28 * alpha})`);
  if (progress >= 0.999) return full;
  return ["case", ["<=", ["line-progress"], progress], full, CLEAR];
}

/** Толщина основной линии по числу отметок в месте: 1 отметка — base, дальше по логарифму, в пределах 1,5–4 px. */
export function arcWidth(weight: number, base: number) {
  return Math.min(4, Math.max(1.5, base + 0.75 * Math.log2(Math.max(1, weight))));
}

/** На телефоне линии чуть толще. */
export const isPhone = () => typeof window !== "undefined" && window.innerWidth <= 640;

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export type ArcOptions = {
  id: string;
  origin: LngLat;
  /** width и opacity у места задают толщину и яркость его дуги напрямую (интро по странам), иначе толщина по weight. */
  destinations: ReadonlyArray<ArcPlace & { width?: number; opacity?: number }>;
  /** Толщина основной линии для места с одной отметкой. */
  width: number;
  /** Прорисовка одной дуги. */
  duration: number;
  /** Сдвиг между соседними группами дуг. */
  stagger: number;
  groups?: number;
  /** Сразу нарисованы (prefers-reduced-motion). */
  instant?: boolean;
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
 * Дуги из одной точки во все места в цветах флага: под основной линией с градиентом белый → красный → жёлтый
 * лежат тёмная подложка (белый читается на бежевом) и размытое красное свечение. Всё — WebGL-слои line;
 * прорисовка и угасание меняют только line-gradient (setPaintProperty), геометрия не пересчитывается.
 */
export function drawArcs(map: MapLibreMap, options: ArcOptions) {
  const arcs = options.destinations
    .map((destination) => ({
      line: greatCircle(options.origin, destination, options.segments),
      width: destination.width ?? arcWidth(destination.weight ?? 1, options.width),
      opacity: destination.opacity ?? 1,
    }))
    .sort((a, b) => a.line.length - b.line.length || Math.abs(a.line[a.line.length - 1]![0] - a.line[0]![0]) - Math.abs(b.line[b.line.length - 1]![0] - b.line[0]![0]));
  const lines = arcs.map((arc) => arc.line);
  const groupOf = arcGroups(lines.length, options.groups ?? 12);
  const groupCount = lines.length ? Math.max(...groupOf) + 1 : 0;
  const sourceId = `${options.id}-src`;
  const layerOf = (kind: ArcLayer, group: number) => `${options.id}-${kind}-${group}`;
  const layerIds = ARC_LAYERS.flatMap((kind) => Array.from({ length: groupCount }, (_, group) => layerOf(kind, group)));
  let frame = 0;
  let removed = false;

  map.addSource(sourceId, {
    type: "geojson",
    lineMetrics: true,
    ...(options.maxzoom === undefined ? {} : { maxzoom: options.maxzoom, tolerance: 0 }),
    data: {
      type: "FeatureCollection",
      features: arcs.map((arc, index) => ({
        type: "Feature",
        properties: { group: groupOf[index] ?? 0, w: arc.width, o: arc.opacity },
        geometry: { type: "LineString", coordinates: arc.line },
      })),
    },
  });
  const before = options.before && map.getLayer(options.before) ? options.before : undefined;
  const width = { line: ["get", "w"], shade: ["+", ["get", "w"], 1], glow: ["*", ["get", "w"], 3.5] };
  // Порядок: все свечения, над ними подложки, сверху линии — соседние дуги не перекрывают чужие линии своим свечением.
  for (const kind of ARC_LAYERS) {
    for (let group = 0; group < groupCount; group++) {
      map.addLayer(
        {
          id: layerOf(kind, group),
          type: "line",
          source: sourceId,
          filter: ["==", ["get", "group"], group],
          layout: { "line-cap": "round", "line-join": "round", visibility: options.hiddenUntilStart ? "none" : "visible" },
          paint: {
            "line-width": width[kind] as never,
            ...(kind === "glow" ? { "line-blur": ["*", ["get", "w"], 1.5] as never } : {}),
            "line-opacity": ["get", "o"] as never,
            "line-gradient": gradientAt(kind, options.instant ? 1 : 0) as never,
          },
        },
        before,
      );
    }
  }

  const paint = (group: number, progress: number, alpha = 1) => {
    for (const kind of ARC_LAYERS) {
      const id = layerOf(kind, group);
      if (map.getLayer(id)) map.setPaintProperty(id, "line-gradient", gradientAt(kind, progress, alpha));
    }
  };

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
    const last = Array.from({ length: groupCount }, () => 0);
    const start = performance.now();
    const tick = (now: number) => {
      if (removed) return resolve();
      let finished = true;
      for (let group = 0; group < groupCount; group++) {
        const raw = (now - start - group * options.stagger) / options.duration;
        const progress = easeInOutSine(Math.min(1, Math.max(0, raw)));
        if (raw < 1) finished = false;
        // Граница сдвигается не мельче ~0,5 % длины: меньше обновлений стиля, глазом не видно.
        if (Math.abs(progress - last[group]!) < 0.005 && progress < 1) continue;
        last[group] = progress;
        paint(group, progress);
      }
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
    /** Группа каждой дуги (в порядке lines): по ней огоньки интро стартуют вместе со своей дугой. */
    groupOf,
    done,
    /** Включить слои (ещё прозрачные): источник нарезается сейчас, а не в момент прорисовки. */
    reveal,
    start: () => {
      reveal();
      begin();
    },
    /** Плавно погасить: прозрачность градиента, шагами не мельче 4 %. */
    fadeOut(ms: number) {
      if (removed) return;
      cancelAnimationFrame(frame);
      const start = performance.now();
      let last = 1;
      const tick = (now: number) => {
        if (removed) return;
        const alpha = 1 - Math.min(1, (now - start) / ms);
        if (last - alpha >= 0.04 || alpha === 0) {
          last = alpha;
          for (let group = 0; group < groupCount; group++) paint(group, 1, alpha);
        }
        if (alpha > 0) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    remove() {
      if (removed) return;
      removed = true;
      cancelAnimationFrame(frame);
      try {
        for (const layerId of layerIds) if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}

export type CountryLabel = LngLat & { name: string; count: number; /** Всегда видна (Россия, Южная Осетия у самого старта). */ pinned?: boolean; below?: boolean };

type Box = { left: number; top: number; right: number; bottom: number };
const GAP = 4;
const LABEL_HEIGHT = 22;
const LABEL_OFFSET = 9;

/**
 * Какие подписи ставить: закреплённые всегда, остальные по убыванию числа отметок, если не наезжают на уже
 * поставленные и целиком на экране. Считается один раз по неподвижной камере — без мигания и перестановок.
 */
export function fitLabels<T extends { count: number; pinned?: boolean; below?: boolean; width: number; x: number; y: number }>(items: ReadonlyArray<T>, view: { width: number; height: number }) {
  const placed: Box[] = [];
  const order = [...items].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.count - a.count);
  const kept: T[] = [];
  for (const item of order) {
    const top = item.below ? item.y + LABEL_OFFSET : item.y - LABEL_OFFSET - LABEL_HEIGHT;
    const box = { left: item.x - item.width / 2, top, right: item.x + item.width / 2, bottom: top + LABEL_HEIGHT };
    if (!item.pinned) {
      if (box.left < 0 || box.top < 0 || box.right > view.width || box.bottom > view.height) continue;
      if (placed.some((other) => box.left < other.right + GAP && box.right > other.left - GAP && box.top < other.bottom + GAP && box.bottom > other.top - GAP)) continue;
    }
    placed.push(box);
    kept.push(item);
  }
  return kept;
}

/**
 * Экранная точка в плоской проекции по центру, зуму и отступам камеры. map.project здесь не подходит: в конце интро
 * у карты ещё стоит проекция глобуса (плоской она становится по выражению от зума), и project даёт сдвинутые точки.
 */
export function mercatorPoint(map: MapLibreMap, place: LngLat) {
  const world = 512 * 2 ** map.getZoom();
  const mx = (lng: number) => ((lng + 180) / 360) * world;
  const my = (lat: number) => {
    const sin = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * RAD);
    return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world;
  };
  const center = map.getCenter();
  const padding = map.getPadding();
  const canvas = map.getCanvas();
  const cx = (canvas.clientWidth + (padding.left ?? 0) - (padding.right ?? 0)) / 2;
  const cy = (canvas.clientHeight + (padding.top ?? 0) - (padding.bottom ?? 0)) / 2;
  let dx = mx(place.longitude) - mx(center.lng);
  // Ближайшая копия мира.
  if (dx > world / 2) dx -= world;
  if (dx < -world / 2) dx += world;
  return { x: cx + dx, y: cy + my(place.latitude) - my(center.lat) };
}

/**
 * Подписи стран «Испания · 140» у концов дуг: картинки, нарисованные на canvas шрифтом сайта на светлой подложке,
 * в WebGL-слое symbol (без DOM). Набор подписей выбирает fitLabels по текущей (уже неподвижной) камере.
 */
export function drawCountryLabels(map: MapLibreMap, id: string, labels: ReadonlyArray<CountryLabel>, options: { fontFamily: string; before?: string }) {
  const sourceId = `${id}-src`;
  const layerId = id;
  const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const images: string[] = [];
  const draw = (label: CountryLabel, name: string) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return 0;
    const head = `${label.name} · `;
    const tail = String(label.count);
    const fontHead = `500 12px ${options.fontFamily}`;
    const fontTail = `700 12px ${options.fontFamily}`;
    context.font = fontHead;
    const headWidth = context.measureText(head).width;
    context.font = fontTail;
    const tailWidth = context.measureText(tail).width;
    const padX = 8;
    const width = Math.ceil(headWidth + tailWidth + padX * 2);
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(LABEL_HEIGHT * ratio);
    context.scale(ratio, ratio);
    context.beginPath();
    context.roundRect(0.5, 0.5, width - 1, LABEL_HEIGHT - 1, LABEL_HEIGHT / 2);
    context.fillStyle = "rgba(251,246,238,0.92)";
    context.fill();
    context.strokeStyle = "rgba(60,30,20,0.14)";
    context.lineWidth = 1;
    context.stroke();
    context.textBaseline = "middle";
    context.fillStyle = "#3e3024";
    context.font = fontHead;
    context.fillText(head, padX, LABEL_HEIGHT / 2 + 0.5);
    context.font = fontTail;
    context.fillText(tail, padX + headWidth, LABEL_HEIGHT / 2 + 0.5);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    if (map.hasImage(name)) map.removeImage(name);
    map.addImage(name, { width: canvas.width, height: canvas.height, data: new Uint8Array(data.data.buffer) }, { pixelRatio: ratio });
    images.push(name);
    return width;
  };
  const canvas = map.getCanvas();
  const view = { width: canvas.clientWidth, height: canvas.clientHeight };
  const measured = labels.flatMap((label, index) => {
    const img = `${id}-${index}`;
    const width = draw(label, img);
    if (!width) return [];
    const point = mercatorPoint(map, label);
    return [{ ...label, img, width, x: point.x, y: point.y }];
  });
  const kept = fitLabels(measured, view);
  map.addSource(sourceId, {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: kept.map((label) => ({ type: "Feature" as const, properties: { img: label.img, below: Boolean(label.below) }, geometry: { type: "Point" as const, coordinates: [label.longitude, label.latitude] } })),
    },
  });
  const before = options.before && map.getLayer(options.before) ? options.before : undefined;
  map.addLayer(
    {
      id: layerId,
      type: "symbol",
      source: sourceId,
      layout: {
        "icon-image": ["get", "img"],
        "icon-anchor": ["case", ["get", "below"], "top", "bottom"],
        "icon-offset": ["case", ["get", "below"], ["literal", [0, LABEL_OFFSET]], ["literal", [0, -LABEL_OFFSET]]],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      paint: { "icon-opacity": 0, "icon-opacity-transition": { duration: 0, delay: 0 } },
    },
    before,
  );
  const fade = (opacity: number, duration: number, delay = 0) => {
    if (!map.getLayer(layerId)) return;
    map.setPaintProperty(layerId, "icon-opacity-transition", { duration, delay });
    map.setPaintProperty(layerId, "icon-opacity", opacity);
  };
  return {
    /** Страны, чьи подписи поместились. */
    shown: kept.map((label) => label.name),
    show: (duration: number, delay = 0) => fade(1, duration, delay),
    fadeOut: (duration: number) => fade(0, duration),
    remove() {
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        for (const image of images) if (map.hasImage(image)) map.removeImage(image);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}

export type ArcSet = ReturnType<typeof drawArcs>;

/** Угловая длина дуги (0…π) по её концам. */
function arcAngle(line: ReadonlyArray<[number, number]>) {
  const [a, b] = [line[0]!, line[line.length - 1]!];
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Точка на дуге на доле f длины: точки greatCircle идут через равные углы, так что доля индекса = доля пути. */
function pointAt(line: ReadonlyArray<[number, number]>, f: number): [number, number] {
  const x = Math.min(1, Math.max(0, f)) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(x));
  const k = x - i;
  const [a, b] = [line[i]!, line[i + 1] ?? line[i]!];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

export type CometOptions = {
  id: string;
  lines: ReadonlyArray<ReadonlyArray<[number, number]>>;
  /** loop — огоньки бегут постоянно, раз в period на каждой дуге; once — по одному, каждый со своей задержкой. */
  loop: boolean;
  period?: number;
  /** Задержка старта для каждой дуги (once); для loop сдвиги равномерно разносятся по периоду. */
  delays?: ReadonlyArray<number>;
  /** Полёт по самой короткой и самой длинной дуге. */
  travel?: [number, number];
  /** Множитель размера огонька (телефон). */
  scale?: number;
};

const FLASH_MS = 650;
type PointFeature = { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Point"; coordinates: [number, number] } };

/**
 * Огоньки: жёлтая светящаяся точка бежит по каждой дуге от Осетии к месту, в конце — короткая жёлтая вспышка-кольцо.
 * Один GeoJSON-источник с точками и три слоя circle (свечение, точка, кольцо); на кадр — один setData, без DOM.
 */
export function runComets(map: MapLibreMap, options: CometOptions) {
  const sourceId = `${options.id}-src`;
  const ids = { glow: `${options.id}-glow`, core: `${options.id}-core`, ring: `${options.id}-ring` };
  const period = options.period ?? 3000;
  const [short, long] = options.travel ?? [1100, 2000];
  const scale = options.scale ?? 1;
  const arcs = options.lines.map((line, index) => ({
    line,
    travel: short + (long - short) * Math.min(1, arcAngle(line) / (Math.PI / 2)),
    // Золотое сечение разносит старты соседних дуг по всему периоду.
    offset: options.loop ? ((index * 0.618034) % 1) * period : (options.delays?.[index] ?? 0),
  }));
  const empty = { type: "FeatureCollection" as const, features: [] as PointFeature[] };
  map.addSource(sourceId, { type: "geojson", data: empty });
  map.addLayer({
    id: ids.ring,
    type: "circle",
    source: sourceId,
    filter: ["==", ["get", "k"], "f"],
    paint: {
      "circle-color": CLEAR,
      "circle-radius": ["interpolate", ["linear"], ["get", "t"], 0, 4 * scale, 1, 20 * scale],
      "circle-stroke-color": FLAG.yellow,
      "circle-stroke-width": ["interpolate", ["linear"], ["get", "t"], 0, 3 * scale, 1, 1],
      "circle-stroke-opacity": ["interpolate", ["linear"], ["get", "t"], 0, 0.95, 1, 0],
      "circle-pitch-alignment": "map",
    },
  });
  map.addLayer({
    id: ids.glow,
    type: "circle",
    source: sourceId,
    filter: ["==", ["get", "k"], "c"],
    paint: { "circle-color": FLAG.yellow, "circle-radius": 14 * scale, "circle-blur": 0.9, "circle-opacity": 0.85 },
  });
  map.addLayer({
    id: ids.core,
    type: "circle",
    source: sourceId,
    filter: ["==", ["get", "k"], "c"],
    paint: { "circle-color": FLAG.yellow, "circle-radius": 4.5 * scale, "circle-stroke-color": "#FFF6D6", "circle-stroke-width": 1.5 },
  });

  let removed = false;
  let frame = 0;
  let wasEmpty = true;
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const begin = performance.now();
  const tick = (now: number) => {
    if (removed) return;
    const t = now - begin;
    const features: PointFeature[] = [];
    let pending = false;
    for (const arc of arcs) {
      let local = t - arc.offset;
      if (local < 0) {
        pending = true;
        continue;
      }
      if (options.loop) local %= period;
      if (local < arc.travel) {
        pending = true;
        features.push({ type: "Feature", properties: { k: "c" }, geometry: { type: "Point", coordinates: pointAt(arc.line, easeInOutSine(local / arc.travel)) } });
      } else if (local < arc.travel + FLASH_MS) {
        pending = true;
        const end = arc.line[arc.line.length - 1]!;
        const f = (local - arc.travel) / FLASH_MS;
        features.push({ type: "Feature", properties: { k: "f", t: 1 - (1 - f) ** 3 }, geometry: { type: "Point", coordinates: end } });
      }
    }
    // Пока ни один огонёк не летит, источник не трогаем: карта не перерисовывается впустую.
    if (features.length || !wasEmpty) {
      (map.getSource(sourceId) as import("maplibre-gl").GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
    }
    wasEmpty = !features.length;
    if (!options.loop && !pending) {
      finish();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    done,
    remove() {
      if (removed) return;
      removed = true;
      cancelAnimationFrame(frame);
      finish();
      try {
        for (const id of Object.values(ids)) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}

export type Comets = ReturnType<typeof runComets>;

/**
 * Точки старта в Осетии: белые с мягким свечением (WebGL-слои circle). pulse() один раз расходится белым кольцом.
 * Первая точка крупнее остальных.
 */
export function drawOrigins(map: MapLibreMap, id: string, places: ReadonlyArray<LngLat>, options: { scale?: number; before?: string } = {}) {
  const scale = options.scale ?? 1;
  const sourceId = `${id}-src`;
  const ids = { glow: `${id}-glow`, ring: `${id}-ring`, core: `${id}-core` };
  map.addSource(sourceId, {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: places.map((place, index) => ({ type: "Feature", properties: { first: index === 0 }, geometry: { type: "Point", coordinates: [place.longitude, place.latitude] } })),
    },
  });
  const size = (first: number, other: number) => ["case", ["get", "first"], first * scale, other * scale];
  const before = options.before && map.getLayer(options.before) ? options.before : undefined;
  map.addLayer({ id: ids.glow, type: "circle", source: sourceId, paint: { "circle-color": FLAG.white, "circle-radius": size(18, 13) as never, "circle-blur": 1, "circle-opacity": 0.9 } }, before);
  map.addLayer(
    {
      id: ids.ring,
      type: "circle",
      source: sourceId,
      paint: {
        "circle-color": CLEAR,
        "circle-radius": 6 * scale,
        "circle-stroke-color": FLAG.white,
        "circle-stroke-width": 2.5,
        "circle-stroke-opacity": 0,
        "circle-radius-transition": { duration: 0, delay: 0 },
        "circle-stroke-opacity-transition": { duration: 0, delay: 0 },
      },
    },
    before,
  );
  map.addLayer(
    {
      id: ids.core,
      type: "circle",
      source: sourceId,
      paint: {
        "circle-color": FLAG.white,
        "circle-radius": size(6.5, 5) as never,
        "circle-stroke-color": "rgba(60,30,20,0.35)",
        "circle-stroke-width": 1,
        "circle-opacity-transition": { duration: 0, delay: 0 },
        "circle-stroke-opacity-transition": { duration: 0, delay: 0 },
      },
    },
    before,
  );
  let frame = 0;
  const has = () => Boolean(map.getLayer(ids.ring));
  return {
    pulse(ms = 1000) {
      if (!has()) return;
      map.setPaintProperty(ids.ring, "circle-radius-transition", { duration: 0, delay: 0 });
      map.setPaintProperty(ids.ring, "circle-stroke-opacity-transition", { duration: 0, delay: 0 });
      map.setPaintProperty(ids.ring, "circle-radius", 6 * scale);
      map.setPaintProperty(ids.ring, "circle-stroke-opacity", 0.95);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!has()) return;
        map.setPaintProperty(ids.ring, "circle-radius-transition", { duration: ms, delay: 0 });
        map.setPaintProperty(ids.ring, "circle-stroke-opacity-transition", { duration: ms, delay: 0 });
        map.setPaintProperty(ids.ring, "circle-radius", 28 * scale);
        map.setPaintProperty(ids.ring, "circle-stroke-opacity", 0);
      });
    },
    fadeOut(ms: number) {
      if (!has()) return;
      const fade = { duration: ms, delay: 0 };
      map.setPaintProperty(ids.glow, "circle-opacity-transition", fade);
      map.setPaintProperty(ids.glow, "circle-opacity", 0);
      map.setPaintProperty(ids.core, "circle-opacity-transition", fade);
      map.setPaintProperty(ids.core, "circle-opacity", 0);
      map.setPaintProperty(ids.core, "circle-stroke-opacity-transition", fade);
      map.setPaintProperty(ids.core, "circle-stroke-opacity", 0);
    },
    remove() {
      cancelAnimationFrame(frame);
      try {
        for (const layer of Object.values(ids)) if (map.getLayer(layer)) map.removeLayer(layer);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        /* Карту уже убрали. */
      }
    },
  };
}
