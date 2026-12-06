import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from "maplibre-gl";

/*
 * Подробная карта Осетии при приближении: рельеф (hillshade из бесплатных плиток высот AWS Terrain Tiles,
 * формат terrarium, без ключа), дороги по классам, реки, сёла и хутора, вершины, перевалы, границы районов.
 * Всё подробное — только в рамке Северной и Южной Осетии и с зума 8, поэтому общий вид мира не меняется.
 */

const DEM_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";
const DEM_ATTRIBUTION = '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Рельеф: Mapzen/AWS</a>';
/** Рельеф грузится только в Кавказском регионе — за его пределами плиток высот нет совсем. */
const DEM_BOUNDS: [number, number, number, number] = [38.5, 40.2, 49.5, 45.8];
/** Рамка подробной карты: Северная и Южная Осетия с соседними ущельями. */
const REGION_BOX: [number, number, number, number] = [42.75, 41.85, 45.15, 43.95];
const REGION = {
  type: "Polygon" as const,
  coordinates: [
    [
      [REGION_BOX[0], REGION_BOX[1]],
      [REGION_BOX[2], REGION_BOX[1]],
      [REGION_BOX[2], REGION_BOX[3]],
      [REGION_BOX[0], REGION_BOX[3]],
      [REGION_BOX[0], REGION_BOX[1]],
    ],
  ],
};
const INSIDE = ["within", REGION] as unknown as FilterSpecification;
const OUTSIDE = ["!", ["within", REGION]] as unknown as FilterSpecification;

/** Зум, с которого включается 3D-рельеф (кнопка «3D»). */
export const TERRAIN_MIN_ZOOM = 10;

const C = {
  shadow: "#6E5E4B",
  highlight: "#FFFBF2",
  accent: "#7D6A52",
  federal: "#EBCB92",
  federalCase: "#A9895A",
  gorge: "#F6E9CF",
  gorgeCase: "#BFA67C",
  minor: "#FCF8F0",
  minorCase: "#CDBB98",
  track: "#8C7556",
  river: "#7F9CA8",
  stream: "#9FB3BB",
  border: "#7A5F43",
  district: "#9C8466",
  label: "#3E3024",
  labelMuted: "#6B5B4A",
  halo: "#F6F0E2",
  peak: "#6B5B4A",
};

const NAME = ["coalesce", ["get", "name:ru"], ["get", "name"]] as unknown as ExpressionSpecification;
const lineClass = (...classes: string[]) => ["match", ["get", "class"], classes, true, false] as unknown as FilterSpecification;
const all = (...filters: unknown[]) => ["all", ...filters] as unknown as FilterSpecification;
const isLine = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
const notTunnel = ["!=", ["get", "brunnel"], "tunnel"];
const zoomLinear = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops] as unknown as ExpressionSpecification;

/** Значок вершины (треугольник) и перевала (седловина), нарисованные на холсте — спрайт OpenFreeMap их не содержит. */
function icon(draw: (ctx: CanvasRenderingContext2D, size: number) => void, size = 22) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, size);
  const data = ctx.getImageData(0, 0, size, size);
  return { width: size, height: size, data: new Uint8Array(data.data.buffer) };
}

function addIcons(map: MapLibreMap) {
  const peak = icon((ctx, s) => {
    ctx.beginPath();
    ctx.moveTo(s / 2, s * 0.18);
    ctx.lineTo(s * 0.86, s * 0.8);
    ctx.lineTo(s * 0.14, s * 0.8);
    ctx.closePath();
    ctx.fillStyle = C.peak;
    ctx.strokeStyle = C.halo;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
  });
  const pass = icon((ctx, s) => {
    ctx.lineCap = "round";
    for (const [width, color] of [
      [5, C.halo],
      [2.2, C.peak],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(s * 0.08, s / 2, s * 0.36, -0.75, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 0.92, s / 2, s * 0.36, Math.PI - 0.75, Math.PI + 0.75);
      ctx.stroke();
    }
  });
  if (peak && !map.hasImage("ik-peak")) map.addImage("ik-peak", peak, { pixelRatio: 2 });
  if (pass && !map.hasImage("ik-pass")) map.addImage("ik-pass", pass, { pixelRatio: 2 });
}

function fontOf(map: MapLibreMap, weight: "Regular" | "Bold" | "Italic") {
  const fonts = (map.getStyle().layers ?? []).flatMap((layer) => {
    if (layer.type !== "symbol" || !layer.layout || !("text-font" in layer.layout)) return [];
    const value = layer.layout["text-font"];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  });
  return [fonts.find((font) => font.endsWith(weight)) ?? fonts[0] ?? "Noto Sans Regular"];
}

/** Слои OpenFreeMap, которые в рамке Осетии заменяют свои (дороги, сёла, границы районов): там их прячем. */
function yieldRegion(map: MapLibreMap) {
  for (const layer of map.getStyle().layers ?? []) {
    if (!("source-layer" in layer)) continue;
    const sourceLayer = layer["source-layer"];
    const replaced =
      (sourceLayer === "transportation" && layer.type === "line") ||
      (sourceLayer === "place" && /village|other/.test(layer.id)) ||
      (sourceLayer === "boundary" && layer.id === "boundary_3");
    if (!replaced) continue;
    const current = map.getFilter(layer.id);
    map.setFilter(layer.id, current ? all(current, OUTSIDE) : OUTSIDE);
  }
}

export function addOssetiaDetail(map: MapLibreMap) {
  if (map.getSource("ik-dem")) return;
  const firstOf = (match: (id: string, type: string) => boolean) => (map.getStyle().layers ?? []).find((layer) => match(layer.id, layer.type))?.id;
  const belowLines = firstOf((id) => id === "waterway") ?? firstOf((_, type) => type === "line");
  const belowLabels = firstOf((_, type) => type === "symbol");
  const regular = fontOf(map, "Regular");
  const bold = fontOf(map, "Bold");
  const italic = fontOf(map, "Italic");

  // 1. Рельеф. Отдельный источник для 3D: MapLibre советует не делить один raster-dem между hillshade и terrain.
  // tileSize 512 для плиток 256 px: на экран нужно вчетверо меньше плиток высот (рельеф мягче, кадры короче).
  const dem = { type: "raster-dem" as const, tiles: [DEM_URL], tileSize: 512, encoding: "terrarium" as const, bounds: DEM_BOUNDS, attribution: DEM_ATTRIBUTION };
  map.addSource("ik-dem", { ...dem, minzoom: 0, maxzoom: 11 });
  map.addSource("ik-dem-terrain", { ...dem, minzoom: 0, maxzoom: 12 });
  map.addLayer(
    {
      id: "ik-hillshade",
      type: "hillshade",
      source: "ik-dem",
      minzoom: 6.5,
      paint: {
        "hillshade-shadow-color": C.shadow,
        "hillshade-highlight-color": C.highlight,
        "hillshade-accent-color": C.accent,
        "hillshade-illumination-direction": 315,
        "hillshade-exaggeration": zoomLinear(6.5, 0, 7.5, 0.3, 10, 0.36, 13, 0.3),
      },
    },
    belowLines,
  );

  addIcons(map);
  yieldRegion(map);

  // 2. Реки и ручьи — над рельефом, под дорогами.
  map.addLayer(
    {
      id: "ik-river",
      type: "line",
      source: "openmaptiles",
      "source-layer": "waterway",
      minzoom: 8,
      filter: all(INSIDE, lineClass("river", "canal"), notTunnel),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": C.river, "line-width": zoomLinear(8, 0.8, 11, 1.6, 14, 3) },
    },
    belowLabels,
  );
  map.addLayer(
    {
      id: "ik-stream",
      type: "line",
      source: "openmaptiles",
      "source-layer": "waterway",
      minzoom: 10,
      filter: all(INSIDE, lineClass("stream", "ditch", "drain"), notTunnel),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": C.stream, "line-width": zoomLinear(10, 0.4, 14, 1.2), "line-opacity": zoomLinear(10, 0.5, 12, 0.9) },
    },
    belowLabels,
  );

  // 3. Дороги по классам: тропы и грунтовки пунктиром, затем горные, по ущельям, федеральные.
  const road = (id: string, classes: string[], minzoom: number, color: string, width: ExpressionSpecification, extra: Record<string, unknown> = {}) =>
    map.addLayer(
      {
        id,
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        minzoom,
        filter: all(INSIDE, isLine, lineClass(...classes)),
        layout: { "line-cap": extra["line-dasharray"] ? "butt" : "round", "line-join": "round" },
        paint: { "line-color": color, "line-width": width, ...extra },
      } as never,
      belowLabels,
    );
  road("ik-road-path", ["path"], 11, C.track, zoomLinear(11, 0.6, 15, 1.3), { "line-dasharray": [2, 2], "line-opacity": 0.8 });
  road("ik-road-track", ["track"], 10, C.track, zoomLinear(10, 0.7, 15, 1.8), { "line-dasharray": [4, 2.5], "line-opacity": 0.85 });
  road("ik-road-minor-case", ["minor", "service"], 10, C.minorCase, zoomLinear(10, 1.2, 15, 5));
  road("ik-road-minor", ["minor", "service"], 10, C.minor, zoomLinear(10, 0.6, 15, 3.6));
  road("ik-road-gorge-case", ["secondary", "tertiary"], 8, C.gorgeCase, zoomLinear(8, 1, 12, 3.2, 15, 7.5));
  road("ik-road-gorge", ["secondary", "tertiary"], 8, C.gorge, zoomLinear(8, 0.5, 12, 2, 15, 5.5));
  road("ik-road-federal-case", ["motorway", "trunk", "primary"], 8, C.federalCase, zoomLinear(8, 1.6, 12, 4.4, 15, 10));
  road("ik-road-federal", ["motorway", "trunk", "primary"], 8, C.federal, zoomLinear(8, 0.9, 12, 3, 15, 8));

  // 4. Граница РСО-Алания (admin_level 4) и районов (6) — тонко, районы пунктиром.
  map.addLayer(
    {
      id: "ik-district",
      type: "line",
      source: "openmaptiles",
      "source-layer": "boundary",
      minzoom: 9,
      filter: all(INSIDE, ["==", ["get", "admin_level"], 6], ["!=", ["get", "maritime"], 1]),
      paint: { "line-color": C.district, "line-width": zoomLinear(9, 0.6, 13, 1.1), "line-dasharray": [3, 2], "line-opacity": 0.8 },
    },
    belowLabels,
  );
  map.addLayer(
    {
      id: "ik-republic",
      type: "line",
      source: "openmaptiles",
      "source-layer": "boundary",
      minzoom: 7,
      filter: all(INSIDE, ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]),
      paint: { "line-color": C.border, "line-width": zoomLinear(7, 1, 12, 1.8), "line-opacity": 0.85 },
    },
    belowLabels,
  );

  // 5. Подписи: вершины с высотой, перевалы, сёла и хутора разным размером.
  const elevation = ["case", ["has", "ele"], ["concat", ["to-string", ["round", ["get", "ele"]]], " м"], ""];
  map.addLayer({
    id: "ik-peak",
    type: "symbol",
    source: "openmaptiles",
    "source-layer": "mountain_peak",
    minzoom: 8,
    filter: all(INSIDE, lineClass("peak", "volcano"), ["any", [">=", ["zoom"], 11], [">=", ["coalesce", ["get", "ele"], 0], ["step", ["zoom"], 4000, 9, 3400, 10, 2800]]]),
    layout: {
      "icon-image": "ik-peak",
      "icon-size": zoomLinear(8, 0.75, 12, 1),
      "symbol-sort-key": ["-", 0, ["coalesce", ["get", "ele"], 0]],
      "text-field": ["format", NAME, { "font-scale": 1 }, "\n", {}, elevation, { "font-scale": 0.82, "text-font": ["literal", regular] }] as never,
      "text-font": italic,
      "text-size": zoomLinear(8, 10, 12, 12),
      "text-anchor": "top",
      "text-offset": [0, 0.55],
      "text-max-width": 8,
      "text-optional": true,
    },
    paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 1.6 },
  });
  map.addLayer({
    id: "ik-pass",
    type: "symbol",
    source: "openmaptiles",
    "source-layer": "mountain_peak",
    minzoom: 10,
    filter: all(INSIDE, lineClass("saddle")),
    layout: {
      "icon-image": "ik-pass",
      "icon-size": 0.9,
      "text-field": ["format", ["case", ["has", "name"], ["concat", "пер. ", NAME], ""], {}, "\n", {}, elevation, { "font-scale": 0.82 }] as never,
      "text-font": italic,
      "text-size": 11,
      "text-anchor": "top",
      "text-offset": [0, 0.6],
      "text-max-width": 8,
      "text-optional": true,
    },
    paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 1.6 },
  });
  const byClass = (village: number, other: number) => ["match", ["get", "class"], "village", village, other];
  const settlement = ["village", "hamlet", "isolated_dwelling", "locality", "suburb", "neighbourhood"];
  map.addLayer({
    id: "ik-place-dot",
    type: "circle",
    source: "openmaptiles",
    "source-layer": "place",
    minzoom: 8,
    filter: all(INSIDE, lineClass(...settlement), ["any", ["==", ["get", "class"], "village"], [">=", ["zoom"], 10]]),
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, byClass(1.6, 1), 12, byClass(3, 2), 14, byClass(3.6, 2.6)] as never,
      "circle-color": C.labelMuted,
      "circle-stroke-color": C.halo,
      "circle-stroke-width": 1,
    },
  });
  map.addLayer({
    id: "ik-place-label",
    type: "symbol",
    source: "openmaptiles",
    "source-layer": "place",
    minzoom: 8,
    filter: all(INSIDE, lineClass(...settlement), ["any", ["==", ["get", "class"], "village"], [">=", ["zoom"], 10]]),
    layout: {
      "text-field": NAME,
      "text-font": ["match", ["get", "class"], "village", ["literal", bold], ["literal", regular]] as never,
      "text-size": ["interpolate", ["linear"], ["zoom"], 8, byClass(10, 9), 12, byClass(13.5, 11), 14, byClass(15, 12.5)] as never,
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.45,
      "text-justify": "auto",
      "text-max-width": 8,
      "symbol-sort-key": ["match", ["get", "class"], "village", 0, 1] as never,
    },
    paint: {
      "text-color": ["match", ["get", "class"], "village", C.label, C.labelMuted] as never,
      "text-halo-color": C.halo,
      "text-halo-width": 1.5,
    },
  });
}

/**
 * Первая отрисовка подписей со значками компилирует шейдеры WebGL (~60–90 мс за раз) — при приближении это
 * давало заметный рывок. Те же слои рисуем один раз почти прозрачными сразу после загрузки, пока карта стоит.
 */
export function warmShaders(map: MapLibreMap) {
  if (map.getSource("ik-warm") || !map.getLayer("ik-peak")) return;
  const [lng, lat] = map.getCenter().toArray();
  const feature = (props: Record<string, unknown>) => ({ type: "Feature" as const, properties: props, geometry: { type: "Point" as const, coordinates: [lng, lat] } });
  map.addSource("ik-warm", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [feature({ class: "peak", name: "·", ele: 1000 }), feature({ class: "saddle", name: "·", ele: 1000 }), feature({ class: "village", name: "·" })] },
  });
  const ids: string[] = [];
  for (const id of ["ik-peak", "ik-pass", "ik-place-dot", "ik-place-label"]) {
    const layer = map.getStyle().layers?.find((item) => item.id === id);
    if (!layer || !("source" in layer)) continue;
    const { minzoom: _min, filter: _filter, "source-layer": _sourceLayer, ...rest } = layer as typeof layer & { "source-layer"?: string };
    const faint = layer.type === "circle" ? { "circle-opacity": 0.01, "circle-stroke-opacity": 0.01 } : { "text-opacity": 0.01, "icon-opacity": 0.01 };
    const overlap = layer.type === "symbol" ? { "icon-allow-overlap": true, "text-allow-overlap": true, "icon-ignore-placement": true, "text-ignore-placement": true } : {};
    map.addLayer({ ...rest, id: `${id}-warm`, source: "ik-warm", layout: { ...(layer.layout ?? {}), ...overlap }, paint: { ...(layer.paint ?? {}), ...faint } } as never);
    ids.push(`${id}-warm`);
  }
  // Рельеф: одна плитка высот общего вида (Кавказ) компилирует оба шейдера hillshade заранее, почти без цвета.
  map.addLayer({ id: "ik-hillshade-warm", type: "hillshade", source: "ik-dem", paint: { "hillshade-exaggeration": 0.01 } }, "ik-hillshade");
  ids.push("ik-hillshade-warm");
  const cleanup = () => {
    for (const id of ids) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource("ik-warm")) map.removeSource("ik-warm");
  };
  // Три кадра после загрузки точки хватает на компиляцию; «idle» во время интро может не наступить долго.
  let frames = 0;
  const onRender = () => {
    if (!map.isSourceLoaded("ik-warm") || !map.isSourceLoaded("ik-dem")) return;
    if (++frames < 3) {
      map.triggerRepaint();
      return;
    }
    map.off("render", onRender);
    cleanup();
  };
  map.on("render", onRender);
  map.once("idle", () => map.triggerRepaint());
}

/** Кнопка «3D»: рельеф объёмом и наклон, только с зума TERRAIN_MIN_ZOOM; ниже — плоская карта. */
export function createTerrainControl(map: MapLibreMap) {
  let on = false;
  const wrap = document.createElement("div");
  wrap.className = "maplibregl-ctrl maplibregl-ctrl-group ik-terrain-ctrl";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ik-terrain-btn";
  button.textContent = "3D";
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "Объёмный рельеф");
  button.title = "Объёмный рельеф";
  wrap.append(button);

  const set = (next: boolean) => {
    if (next === on) return;
    on = next;
    button.setAttribute("aria-pressed", String(on));
    wrap.classList.toggle("is-on", on);
    if (on) {
      map.setTerrain({ source: "ik-dem-terrain", exaggeration: 1.35 });
      try {
        map.setSky({ "sky-color": "#E9E1CF", "horizon-color": "#F4EDDF", "fog-color": "#F4EDDF", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 });
      } catch {
        /* Небо — украшение, без него 3D работает. */
      }
      map.dragRotate.enable();
      map.touchPitch.enable();
      map.easeTo({ pitch: 58, bearing: -18, duration: 900 });
    } else {
      map.dragRotate.disable();
      map.touchPitch.disable();
      map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
      map.once("moveend", () => {
        if (!on) map.setTerrain(null);
      });
    }
  };
  const sync = () => {
    const allowed = map.getZoom() >= TERRAIN_MIN_ZOOM - 0.01;
    wrap.hidden = !allowed;
    if (!allowed && on) set(false);
  };
  button.addEventListener("click", () => set(!on));

  return {
    onAdd() {
      map.on("zoomend", sync);
      sync();
      return wrap;
    },
    onRemove() {
      map.off("zoomend", sync);
      wrap.remove();
    },
  };
}
