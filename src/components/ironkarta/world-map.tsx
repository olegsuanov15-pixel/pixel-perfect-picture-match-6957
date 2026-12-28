import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import borders from "@/data/ossetia-borders.json";
import type { MapFocus } from "@/lib/map-geo";
import { plural } from "@/lib/family-normalization";
import { introAllowed, introStart, runIntro, type IntroStats } from "./map-intro";
import { runFamilyPath } from "./family-path-map";
import { addOssetiaDetail, createTerrainControl, warmShaders } from "./ossetia-detail";
import type { FamilyPath } from "@/lib/family-path";
import { createVillagePulse } from "./village-pulse";

/* Палитра Иронкарты. Меняется здесь, остальной код карты трогать не нужно. */
const IK = {
  land: "#EAE2CE",
  landLow: "#CDBF9B",
  water: "#B9C6CC",
  waterLine: "#A3B3BA",
  green: "#D9D6B4",
  building: "#DCD0B6",
  road: "#FBF6EE",
  roadMajor: "#F4E7CF",
  roadCase: "#D3C4A3",
  border: "#FFFFFF",
  borderSub: "#C2B190",
  label: "#3E3024",
  labelHalo: "#F6F0E2",
  accent: "#8B1E24",
};

// Подписи карты по-русски, иначе латиницей: местное письмо (грузинское, арабское, деванагари…) тянуло
// десятки файлов шрифтов на телефоне (задание 9.12, п. 5). Местное название только если нет ни того, ни другого.
/**
 * Плитки на время интро (проверка перед анонсом 28.12.2026): шар и перелёт к Осетии берут плитки на уровень
 * грубее нужного. Векторная плитка при увеличении остаётся чёткой, на маленьком шаре разницы не видно, а
 * скачивается в несколько раз меньше (было около 13 МБ на телефоне). Возвращает функцию, которая снимает
 * ограничение: после посадки камеры, пропуска интро или плоской карты по таймеру.
 */
/** На отдалении (шар, широкий перелёт) плитки на два уровня грубее; ближе к Осетии полные: там пауза интро и подписи городов. */
const INTRO_TILE_DROP = 2;
const INTRO_FULL_TILES_ZOOM = 4.5;
function capIntroTiles(map: MapLibreMap): () => void {
  const sources = Object.entries(map.getStyle()?.sources ?? {})
    .filter(([, spec]) => spec.type === "vector")
    .map(([id]) => map.getSource(id) as unknown as { maxzoom: number } | undefined)
    .filter((source): source is { maxzoom: number } => Boolean(source));
  const original = sources.map((source) => source.maxzoom);
  const apply = () => {
    const zoom = map.getZoom();
    const cap = zoom >= INTRO_FULL_TILES_ZOOM ? Infinity : Math.max(1, Math.floor(zoom) - INTRO_TILE_DROP);
    sources.forEach((source, i) => {
      source.maxzoom = Math.min(original[i]!, cap);
    });
  };
  apply();
  map.on("move", apply);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    map.off("move", apply);
    sources.forEach((source, i) => {
      source.maxzoom = original[i]!;
    });
    map.triggerRepaint();
  };
}

/** Радиус шара MapLibre (globe) в пикселях на зуме z: мир 512·2^z по экватору (сверено по снимкам 390–1920: 186–193 px). */
function globeRadius(zoom: number) {
  return Math.round((512 * 2 ** zoom) / (2 * Math.PI));
}

const LABEL = ["coalesce", ["get", "name:ru"], ["get", "name:latin"], ["get", "name"]];
const STYLE = "https://tiles.openfreemap.org/styles/positron";

export type MapPoint = {
  id: string;
  family: string;
  slug: string;
  country: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  note?: string;
  /** Тип памятника (слой «Памятники»): своя иконка и цвет вместо точки отметки. */
  monument?: MonumentKind;
  /** Покинутое село («Потерянная Осетия»): развалины — пустой кружок, на грани вымирания — наполовину заполненный. */
  abandoned?: "ruins" | "dying";
  /** Живое село: фамилии, которые оттуда (список кластера и карточка села). */
  families?: { name: string; slug: string }[];
  /** Уточнение к названию села: «Верхний или Нижний, по источнику не ясно». */
  caption?: string;
  /** Сколько отметок стоит за этой точкой города. */
  count?: number;
};

export type MonumentKind = "tower" | "crypt" | "shrine" | "dwelling" | "memorial" | "other";

/** Простые силуэты 24×24 для меток памятников: башня, склеп, святилище, жильё, памятный знак. */
const MONUMENT_GLYPH: Record<MonumentKind, string> = {
  tower: "M7.5 22 8.4 9H7V3h2.5v2h1.75V3h1.5v2h1.75V3H17v6h-1.4l.9 13h-3.5v-4.5a1 1 0 0 0-2 0V22z",
  crypt: "M4 22V12l8-9 8 9v10h-6v-4a2 2 0 0 0-4 0v4z",
  shrine: "M10.5 2h3v5h5v3h-5v12h-3V10h-5V7h5z",
  dwelling: "M3 12 12 4l9 8h-2v10h-5v-6h-4v6H5V12z",
  memorial: "M10 2h4l1.2 15H17v5H7v-5h1.8z",
  other: "M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14z",
};

const isMonumentGroup = (group: MapPoint[]) => group.every((point) => point.monument);
const isAbandonedGroup = (group: MapPoint[]) => group.every((point) => point.abandoned);
/** Живое село слоя «Селения» (не покинутое и не отметка фамилии). */
const isLiveVillage = (point: MapPoint) => point.id.startsWith("village:") && !point.abandoned;
const isVillageGroup = (group: MapPoint[]) =>
  group.some(isLiveVillage) && group.every((point) => isLiveVillage(point) || point.abandoned);
/** Пульсация живых сёл (WebGL) у каждой карты. */
const pulses = new WeakMap<MapLibreMap, ReturnType<typeof createVillagePulse>>();

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

/** Zoom that fits the focus span into the visible part of the map (MapLibre uses 512px tiles). */
function viewFor(focus: MapFocus | null, viewWidth: number, viewHeight: number) {
  if (!focus) return { center: [30, 40] as [number, number], zoom: 2.3 };
  const width = Math.max(viewWidth, 240);
  const height = Math.max(viewHeight, 200);
  const stretch = 1 / Math.cos((Math.min(Math.abs(focus.latitude), 80) * Math.PI) / 180);
  const lonZoom = Math.log2((width * 360) / (512 * Math.max(focus.spanLon, 0.02)));
  const latZoom = Math.log2((height * 360) / (512 * Math.max(focus.spanLat, 0.02) * stretch));
  let zoom = Math.min(lonZoom, latZoom);
  if (focus.spanLat <= 0.5) zoom = Math.max(zoom, 12.5);
  return { center: [focus.longitude, focus.latitude] as [number, number], zoom: Math.max(1.4, Math.min(16, zoom)) };
}

/** On the map home the search panel and bottom sheet float over the map: keep the focus clear of them. */
function overlayPadding(container: HTMLElement) {
  const app = container.closest(".map-app");
  const none = { top: 0, bottom: 0, left: 0, right: 0 };
  if (!app) return none;
  const box = container.getBoundingClientRect();
  const panel = app.querySelector(".map-search-panel")?.getBoundingClientRect();
  const sheet = app.querySelector(".map-bottom-sheet")?.getBoundingClientRect();
  const top = panel ? Math.max(0, panel.bottom - box.top) + 12 : 0;
  const bottom = sheet ? Math.max(0, box.bottom - sheet.top) + 12 : 0;
  return top + bottom < box.height - 160 ? { ...none, top, bottom } : none;
}

function viewInside(focus: MapFocus | null, container: HTMLElement) {
  const padding = overlayPadding(container);
  return { ...viewFor(focus, container.clientWidth, container.clientHeight - padding.top - padding.bottom), padding };
}

function pointHref(point: MapPoint) {
  if (point.monument) return `/?mode=monuments&point=${encodeURIComponent(point.id)}`;
  if (point.id.startsWith("abandoned:")) return `/?mode=settlements&villages=abandoned&point=${encodeURIComponent(point.id)}`;
  if (!point.slug) return "";
  return point.id.startsWith("village:") ? `/village/${encodeURIComponent(point.slug)}` : `/surname/${encodeURIComponent(point.slug)}`;
}

function cardHtml(point: MapPoint) {
  const title = point.city || point.family;
  const place = [point.country, point.city && point.city !== title ? point.city : ""].filter(Boolean).join(" · ");
  const href = pointHref(point);
  const heading = href ? `<a href="${escapeHtml(href)}">${escapeHtml(title)}</a>` : escapeHtml(title);
  return `<div class="ik-card"><h3>${heading}</h3>${point.caption ? `<p>${escapeHtml(point.caption)}</p>` : ""}${place ? `<p>${escapeHtml(place)}</p>` : ""}${point.note ? `<p>${escapeHtml(point.note)}</p>` : ""}</div>`;
}

function setPaint(map: MapLibreMap, layerId: string, prop: string, value: unknown) {
  try {
    map.setPaintProperty(layerId, prop as never, value as never);
  } catch {
    /* У слоя OpenFreeMap может не быть этого свойства. */
  }
}

function setLayout(map: MapLibreMap, layerId: string, prop: string, value: unknown) {
  try {
    map.setLayoutProperty(layerId, prop as never, value as never);
  } catch {
    /* У слоя OpenFreeMap может не быть этого свойства. */
  }
}

function applyIronkartaStyle(map: MapLibreMap) {
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id.toLowerCase();
    if (layer.type === "background") {
      setPaint(map, layer.id, "background-color", ["interpolate", ["linear"], ["zoom"], 3, IK.landLow, 8, IK.land]);
      continue;
    }
    if (layer.type === "fill") {
      if (/water|ocean|lake|river/.test(id)) setPaint(map, layer.id, "fill-color", IK.water);
      else if (/wood|forest|park|grass|landcover|green|nature/.test(id)) {
        setPaint(map, layer.id, "fill-color", IK.green);
        setPaint(map, layer.id, "fill-opacity", 0.6);
      } else if (/building/.test(id)) setPaint(map, layer.id, "fill-color", IK.building);
      else if (/landuse|residential|aeroway/.test(id)) setPaint(map, layer.id, "fill-color", IK.land);
      continue;
    }
    if (layer.type === "fill-extrusion") {
      setPaint(map, layer.id, "fill-extrusion-color", IK.building);
      continue;
    }
    if (layer.type === "line") {
      if (/water|river|stream|canal/.test(id)) setPaint(map, layer.id, "line-color", IK.waterLine);
      else if (/boundary|admin|border/.test(id)) {
        const country = /country|admin_level.?2|_2|level_2|disputed/.test(id);
        setPaint(map, layer.id, "line-color", country ? IK.border : IK.borderSub);
      } else if (/casing|outline/.test(id)) setPaint(map, layer.id, "line-color", IK.roadCase);
      else if (/motorway|trunk|primary|major/.test(id)) setPaint(map, layer.id, "line-color", IK.roadMajor);
      else if (/road|highway|street|minor|path|track|bridge|tunnel|rail/.test(id)) setPaint(map, layer.id, "line-color", IK.road);
      continue;
    }
    if (layer.type === "symbol" && layer.layout && "text-field" in layer.layout && layer.layout["text-field"]) {
      setLayout(map, layer.id, "text-field", LABEL);
      setPaint(map, layer.id, "text-color", /water|ocean|sea/.test(id) ? "#6E8189" : IK.label);
      setPaint(map, layer.id, "text-halo-color", IK.labelHalo);
      setPaint(map, layer.id, "text-halo-width", 1.2);
    }
  }
}

const CLUSTER_RADIUS = 46;

function makePin(point: MapPoint, selectedId: string, onSelect: ((point: MapPoint) => void) | undefined) {
  const el = document.createElement("div");
  el.className = `ik-pin${isLiveVillage(point) ? " ik-village" : ""}${point.monument ? ` ik-monument is-${point.monument}` : ""}${point.abandoned ? ` ik-abandoned is-${point.abandoned}` : ""}${point.id === selectedId ? " is-selected" : ""}`;
  if (point.monument) el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${MONUMENT_GLYPH[point.monument]}"/></svg>`;
  if (point.count && point.count > 1) {
    const badge = document.createElement("span");
    badge.className = "pin-count";
    badge.textContent = point.count > 999 ? "999+" : String(point.count);
    el.append(badge);
  }
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.setAttribute("aria-label", [point.city || point.family, point.caption, point.note].filter(Boolean).join(", "));
  const choose = () => onSelect?.(point);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    choose();
  });
  el.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    choose();
  });
  return el;
}

/** Zoom the cluster button flies to; beyond it a cluster is shown as a list. */
const LIST_ZOOM = 15;

/** Pixel size of the group's bounding box at a zoom level (MapLibre world is 512px at zoom 0). */
function spreadAt(maplibre: typeof import("maplibre-gl"), group: MapPoint[], zoom: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of group) {
    const m = maplibre.MercatorCoordinate.fromLngLat([point.longitude as number, point.latitude as number]);
    minX = Math.min(minX, m.x);
    maxX = Math.max(maxX, m.x);
    minY = Math.min(minY, m.y);
    maxY = Math.max(maxY, m.y);
  }
  const world = 512 * 2 ** zoom;
  return Math.hypot((maxX - minX) * world, (maxY - minY) * world);
}

/**
 * A cluster opens as a list when zooming in would not split it: all points share one place,
 * the map is already as close as the cluster button goes, or the points stay within one cluster there.
 */
export function clusterOpensAsList(maplibre: typeof import("maplibre-gl"), group: MapPoint[], zoom: number, maxZoom: number) {
  const target = Math.min(maxZoom, LIST_ZOOM);
  if (zoom >= target - 0.01) return true;
  return spreadAt(maplibre, group, target) < CLUSTER_RADIUS;
}

type ClusterEntry = { name: string; href: string; count: number; sub?: string; point?: MapPoint };

/**
 * Surnames of a cluster: alphabetical, repeats merged into a count. A village with its surnames is
 * listed once with their number («Мизур · 3 фамилии») and opens on the map instead of a page.
 */
export function clusterEntries(group: MapPoint[]): ClusterEntry[] {
  const byName = new globalThis.Map<string, ClusterEntry>();
  for (const point of group) {
    if (point.families) {
      const count = point.families.length;
      byName.set(`village|${point.id}`, {
        name: point.city || point.family,
        href: "",
        count: 1,
        sub: [`${count} ${plural(count, "фамилия", "фамилии", "фамилий")}`, point.caption].filter(Boolean).join(" · "),
        point,
      });
      continue;
    }
    const name = point.family || point.city || point.country;
    const href = pointHref(point);
    const key = `${name}|${href}`;
    const entry = byName.get(key);
    if (entry) entry.count++;
    else byName.set(key, { name, href, count: 1 });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

/** «Барселона · 70 отметок»; the place is named only when every point is in it. */
export function clusterTitle(group: MapPoint[]) {
  const places = new Set(group.map((point) => point.city || point.country));
  const count = isMonumentGroup(group)
    ? `${group.length} ${plural(group.length, "памятник", "памятника", "памятников")}`
    : isAbandonedGroup(group)
    ? `${group.length} ${plural(group.length, "покинутое село", "покинутых села", "покинутых сёл")}`
    : isVillageGroup(group)
    ? `${group.length} ${plural(group.length, "селение", "селения", "селений")}`
    : `${group.length} ${plural(group.length, "отметка", "отметки", "отметок")}`;
  return places.size === 1 ? `${[...places][0]} · ${count}` : count;
}

function clusterListElement(group: MapPoint[], close: () => void, pick: (point: MapPoint) => void) {
  const root = document.createElement("div");
  root.className = "ik-list";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", clusterTitle(group));
  const head = document.createElement("div");
  head.className = "ik-list-head";
  const title = document.createElement("h3");
  title.textContent = clusterTitle(group);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ik-list-close";
  button.setAttribute("aria-label", "Закрыть список");
  button.textContent = "×";
  button.addEventListener("click", close);
  head.append(title, button);
  const list = document.createElement("ul");
  for (const entry of clusterEntries(group)) {
    const item = document.createElement("li");
    if (entry.point) {
      // Село: нажатие выбирает его на карте (карта приближается, открывается карточка с фамилиями).
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ik-list-village";
      button.textContent = entry.name;
      const village = entry.point;
      button.addEventListener("click", () => pick(village));
      item.append(button);
      if (entry.sub) {
        const sub = document.createElement("small");
        sub.textContent = entry.sub;
        item.append(sub);
      }
      list.append(item);
      continue;
    }
    const label = document.createElement(entry.href ? "a" : "span");
    label.textContent = entry.name;
    if (entry.href) (label as HTMLAnchorElement).href = entry.href;
    item.append(label);
    if (entry.count > 1) {
      const count = document.createElement("small");
      count.textContent = `×${entry.count}`;
      item.append(count);
    }
    list.append(item);
  }
  root.append(head, list);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  return root;
}

/** One open cluster list per map: a popup on wide screens, a bottom sheet on phones. */
const openLists = new WeakMap<MapLibreMap, () => void>();

function showClusterList(map: MapLibreMap, maplibre: typeof import("maplibre-gl"), group: MapPoint[], center: [number, number], opener: HTMLElement, fromKeyboard: boolean, onSelect: ((point: MapPoint) => void) | undefined) {
  openLists.get(map)?.();
  let closed = false;
  let cleanup = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    openLists.delete(map);
    cleanup();
    if (fromKeyboard && opener.isConnected) opener.focus();
  };
  const content = clusterListElement(group, close, (point) => {
    close();
    if (onSelect) onSelect(point);
    else map.flyTo({ center: [point.longitude as number, point.latitude as number], zoom: Math.max(map.getZoom() + 2, 12) });
  });
  if (window.matchMedia("(max-width: 640px)").matches) {
    const backdrop = document.createElement("div");
    backdrop.className = "ik-list-backdrop";
    backdrop.addEventListener("click", close);
    content.classList.add("is-sheet");
    content.setAttribute("aria-modal", "true");
    document.body.append(backdrop, content);
    cleanup = () => {
      backdrop.remove();
      content.remove();
    };
  } else {
    const popup = new maplibre.Popup({ offset: 30, closeButton: false, maxWidth: "320px", className: "ik-popup ik-popup-list" }).setLngLat(center).setDOMContent(content).addTo(map);
    popup.on("close", close);
    cleanup = () => popup.remove();
  }
  openLists.set(map, close);
  // С клавиатуры фокус переходит в список; после клика мышью кольцо фокуса не нужно.
  if (fromKeyboard) content.querySelector<HTMLElement>(".ik-list-close")?.focus();
}

function makeCluster(map: MapLibreMap, maplibre: typeof import("maplibre-gl"), group: MapPoint[], center: [number, number], onSelect: ((point: MapPoint) => void) | undefined) {
  const el = document.createElement("div");
  const count = group.length;
  const asList = clusterOpensAsList(maplibre, group, map.getZoom(), map.getMaxZoom());
  el.className = `ik-cluster${count >= 100 ? " is-xl" : count >= 20 ? " is-lg" : ""}${isMonumentGroup(group) ? " is-monument" : isAbandonedGroup(group) ? " is-abandoned" : isVillageGroup(group) ? " is-village" : ""}`;
  el.textContent = String(count);
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.setAttribute("aria-label", asList ? `${clusterTitle(group)}, показать список` : `${clusterTitle(group)}, приблизить`);
  if (asList) el.setAttribute("aria-haspopup", "dialog");
  const open = (fromKeyboard = false) => {
    if (asList) {
      showClusterList(map, maplibre, group, center, el, fromKeyboard, onSelect);
      return;
    }
    const bounds = new maplibre.LngLatBounds();
    for (const point of group) bounds.extend([point.longitude as number, point.latitude as number]);
    map.fitBounds(bounds, { padding: 80, maxZoom: LIST_ZOOM, duration: 700 });
  };
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    open();
  });
  el.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open(true);
  });
  return el;
}

function placeMarkers(
  map: MapLibreMap,
  maplibre: typeof import("maplibre-gl"),
  points: readonly MapPoint[],
  selectedId: string,
  showPopup: boolean,
  onSelect: ((point: MapPoint) => void) | undefined,
  store: globalThis.Map<string, { marker: Marker; el: HTMLElement }>,
) {
  for (const entry of store.values()) entry.marker.remove();
  store.clear();
  const seen = new Set<string>();
  const items: { point: MapPoint; x: number; y: number }[] = [];
  // Расстояния для кластеров — в пикселях плоской карты на текущем зуме: на обычной карте это то же, что
  // map.project, а во время интро (глобус) кластеры получаются такими же, как на обычной главной.
  const world = 512 * 2 ** map.getZoom();
  for (const point of points) {
    if (point.latitude === null || point.longitude === null || seen.has(point.id)) continue;
    seen.add(point.id);
    const mercator = maplibre.MercatorCoordinate.fromLngLat([point.longitude, point.latitude]);
    items.push({ point, x: mercator.x * world, y: mercator.y * world });
  }
  const groups: { x: number; y: number; first: MapPoint; members: MapPoint[] }[] = [];
  for (const item of items) {
    if (item.point.id === selectedId) {
      groups.push({ x: item.x, y: item.y, first: item.point, members: [item.point] });
      continue;
    }
    const near = groups.find((group) => group.first.id !== selectedId && Math.hypot(group.x - item.x, group.y - item.y) < CLUSTER_RADIUS);
    if (near) near.members.push(item.point);
    else groups.push({ x: item.x, y: item.y, first: item.point, members: [item.point] });
  }
  // Пульсируют только отдельные точки живых сёл, у кластеров — только цвет.
  pulses.get(map)?.setPoints(
    groups.flatMap((group) =>
      group.members.length === 1 && isLiveVillage(group.first)
        ? [{ id: group.first.id, longitude: group.first.longitude as number, latitude: group.first.latitude as number }]
        : [],
    ),
  );
  for (const group of groups) {
    if (group.members.length === 1) {
      const point = group.first;
      const el = makePin(point, selectedId, onSelect);
      const marker = new maplibre.Marker({ element: el, anchor: "center", opacityWhenCovered: 0 }).setLngLat([point.longitude as number, point.latitude as number]);
      if (showPopup) marker.setPopup(new maplibre.Popup({ offset: 14, closeButton: false, className: "ik-popup" }).setHTML(cardHtml(point)));
      marker.addTo(map);
      store.set(point.id, { marker, el });
      continue;
    }
    let lng = 0;
    let lat = 0;
    for (const point of group.members) {
      lng += point.longitude as number;
      lat += point.latitude as number;
    }
    const center: [number, number] = [lng / group.members.length, lat / group.members.length];
    const el = makeCluster(map, maplibre, group.members, center, onSelect);
    const marker = new maplibre.Marker({ element: el, anchor: "center", opacityWhenCovered: 0 }).setLngLat(center);
    marker.addTo(map);
    store.set(`cluster:${group.first.id}`, { marker, el });
  }
}

function addBorders(map: MapLibreMap) {
  if (map.getSource("ossetia-borders")) return;
  map.addSource("ossetia-borders", { type: "geojson", data: borders as never });
  map.addLayer({
    id: "ossetia-borders-fill",
    type: "fill",
    source: "ossetia-borders",
    paint: {
      "fill-color": ["match", ["get", "name"], "Абхазия", "#8AA8B0", "Южная Осетия", "#C4A574", IK.land],
      "fill-opacity": 0.22,
    },
  });
  map.addLayer({
    id: "ossetia-borders-line",
    type: "line",
    source: "ossetia-borders",
    paint: { "line-color": IK.border, "line-width": 1.75 },
  });
  const font = (map.getStyle().layers ?? []).flatMap((layer) => {
    if (layer.type !== "symbol" || !layer.layout || !("text-font" in layer.layout)) return [];
    const value = layer.layout["text-font"];
    return Array.isArray(value) && value.every((item) => typeof item === "string") ? [value] : [];
  })[0];
  if (!font) return;
  map.addLayer({
    id: "ossetia-borders-label",
    type: "symbol",
    source: "ossetia-borders",
    layout: { "text-field": ["get", "name"], "text-size": 13, "text-font": font as never },
    paint: { "text-color": IK.label, "text-halo-color": IK.labelHalo, "text-halo-width": 1.4 },
  });
}

export function WorldMap({
  selected = "",
  onSelect,
  points = [],
  showPopup = true,
  focus = null,
  intro = null,
  introReplay = false,
  path = null,
}: {
  selected?: string;
  onSelect?: (point: MapPoint) => void;
  points?: MapPoint[];
  showPopup?: boolean;
  focus?: MapFocus | null;
  /** Числа для интро главной; null — интро на этой карте не бывает. */
  intro?: IntroStats | null;
  /** ?intro=1: показать интро ещё раз, даже если оно уже было. */
  introReplay?: boolean;
  /** «Путь фамилии»: дуги из родового селения к местам отметок; пока он есть, камерой управляет он. */
  path?: FamilyPath | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<typeof import("maplibre-gl") | null>(null);
  const markersRef = useRef(new globalThis.Map<string, { marker: Marker; el: HTMLElement }>());
  const focusRef = useRef(focus);
  const onSelectRef = useRef(onSelect);
  const showPopupRef = useRef(showPopup);
  const selectedRef = useRef(selected);
  const pointsRef = useRef(points);
  const appliedFocus = useRef<string | null>(null);
  const introRef = useRef(intro);
  const introReplayRef = useRef(introReplay);
  const introActive = useRef(false);
  introRef.current = intro;
  introReplayRef.current = introReplay;
  const [ready, setReady] = useState(false);
  focusRef.current = focus;
  onSelectRef.current = onSelect;
  showPopupRef.current = showPopup;
  selectedRef.current = selected;
  pointsRef.current = points;
  const pathRef = useRef(path);
  pathRef.current = path;
  const pathKey = path?.key ?? "";
  const focusKey = focus ? `${focus.latitude},${focus.longitude},${focus.spanLat},${focus.spanLon}` : "";
  const pointsKey = points.map((point) => `${point.id}:${point.latitude}:${point.longitude}:${point.family}:${point.note ?? ""}:${point.monument ?? ""}:${point.abandoned ?? ""}`).join("|");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: MapLibreMap | null = null;
    let cancelled = false;
    let stopIntro: (() => void) | null = null;
    let introFallback = 0;
    let introArm = 0;
    let releaseIntroTiles: () => void = () => {};
    const observer = new ResizeObserver(() => map?.resize());
    observer.observe(container);
    // Силуэт глобуса на месте будущего шара: центр карты с отступами, радиус шара на стартовом зуме интро.
    {
      const pad = viewInside(focusRef.current, container).padding;
      const x = (container.clientWidth + (pad.left ?? 0) - (pad.right ?? 0)) / 2;
      const y = (container.clientHeight + (pad.top ?? 0) - (pad.bottom ?? 0)) / 2;
      container.style.setProperty("--ik-globe-x", `${x}px`);
      container.style.setProperty("--ik-globe-y", `${y}px`);
      container.style.setProperty("--ik-globe-r", `${globeRadius(introStart.zoom)}px`);
    }
    void import("maplibre-gl").then((maplibre) => {
      if (cancelled || !containerRef.current) return;
      libRef.current = maplibre;
      const start = viewInside(focusRef.current, container);
      const stats = introRef.current;
      const playIntro = Boolean(stats) && introAllowed(introReplayRef.current);
      introActive.current = playIntro;
      if (playIntro) container.classList.add("is-intro", "is-waiting");
      map = new maplibre.Map({
        container,
        style: STYLE,
        center: playIntro ? introStart.center : start.center,
        zoom: playIntro ? introStart.zoom : start.zoom,
        attributionControl: false,
        // Интро: плитки шара не выбрасываются, когда камера уходит к Владикавказу и возвращается,
        // и не гаснут на время подгрузки. Иначе шар на отдалении на миг пустой.
        maxTileCacheZoomLevels: playIntro ? 8 : 5,
        ...(playIntro ? { maxTileCacheSize: 800, fadeDuration: 0 } : {}),
        dragRotate: false,
        pitchWithRotate: false,
        cooperativeGestures: !container.closest(".map-app"),
        locale: {
          "NavigationControl.ZoomIn": "Приблизить",
          "NavigationControl.ZoomOut": "Отдалить",
          "AttributionControl.ToggleAttribution": "Атрибуция карты",
          "AttributionControl.MapFeedback": "Сообщить об ошибке на карте",
          "CooperativeGesturesHandler.WindowsHelpText": "Чтобы изменить масштаб, крутите колесо с зажатой клавишей Ctrl",
          "CooperativeGesturesHandler.MacHelpText": "Чтобы изменить масштаб, крутите колесо с зажатой клавишей ⌘",
          "CooperativeGesturesHandler.MobileHelpText": "Двигайте карту двумя пальцами",
        },
      });
      map.setPadding(start.padding);
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibre.AttributionControl({ compact: false }), "bottom-right");
      mapRef.current = map;
      pulses.set(map, createVillagePulse(map));
      // Интро ждёт плитки глобуса. Не дождались за 4 с от создания карты: сразу плоская карта без анимации
      // (решение владельца 10.12.2026). Таймер здесь, а не в «load»: событие load само ждёт плиток.
      let introPhase: "waiting" | "started" | "flat" = playIntro ? "waiting" : "flat";
      if (playIntro)
        introFallback = window.setTimeout(() => {
          if (introPhase !== "waiting" || cancelled || !map) return;
          introPhase = "flat";
          releaseIntroTiles();
          container.dataset["introTiles"] = "timeout";
          try {
            map.setProjection({ type: "mercator" });
          } catch {
            /* Стиль ещё не разобран: глобус тогда и не поставится. */
          }
          const end = viewInside(focusRef.current, container);
          map.jumpTo({ center: end.center, zoom: end.zoom, padding: end.padding });
          container.classList.remove("is-waiting", "is-intro");
          container.dataset["projection"] = "mercator";
          introActive.current = false;
          placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
        }, 4000);
      // Глобус и цвета Иронкарты сразу при разборе стиля, до плиток: иначе первые секунды виден белый шар positron.
      map.once("style.load", () => {
        if (!map) return;
        // Не тип globe: тот между зумами 11 и 12 сам перетекает в плоскую карту и на эту секунду показывает обратную сторону.
        if (introPhase === "waiting") {
          map.setProjection({ type: "vertical-perspective" });
          releaseIntroTiles = capIntroTiles(map);
        }
        try {
          applyIronkartaStyle(map);
        } catch (error) {
          console.error(error);
        }
        container.classList.add("is-styled");
        // Для проверок (e2e/glavnaya.mjs): какая проекция стоит после открытия.
        container.dataset["projection"] = introPhase === "waiting" ? "globe" : "mercator";
      });
      if (playIntro)
        map.once("render", () => {
          if (!cancelled && introPhase === "waiting") container.classList.remove("is-waiting");
        });
      try {
        // Во время интро маркеров нет: точки проявляет слой волны, кластеры ставятся один раз в конце.
        if (!playIntro) placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
      } catch (error) {
        console.error(error);
      }
      map.on("load", () => {
        if (cancelled || !map) return;
        try {
          applyIronkartaStyle(map);
          addOssetiaDetail(map);
          addBorders(map);
          pulses.get(map)?.install();
          map.addControl(createTerrainControl(map), "top-right");
          // Во время интро не компилируем шейдеры подробной карты: это заметно в анимации глобуса.
          if (introPhase === "flat") warmShaders(map);
        } catch (error) {
          console.error(error);
        }
        if (introPhase === "flat") placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
        map.on("zoomend", () => {
          if (!map || introActive.current) return;
          placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
        });
        if (playIntro && stats && introPhase === "waiting") {
          const current = map;
          const begin = () => {
            if (introPhase !== "waiting" || cancelled) return;
            introPhase = "started";
            window.clearTimeout(introFallback);
            container.dataset["introTiles"] = "loaded";
            container.classList.remove("is-waiting");
            // Шейдеры подписей компилируются, пока шар ещё стоит, а не в момент остановки камеры.
            try {
              warmShaders(current);
            } catch {
              /* Подписи дорисуются при первом приближении. */
            }
            stopIntro = runIntro({
            map: current,
            container,
            stats,
            points: pointsRef.current.flatMap((point) => (point.latitude === null || point.longitude === null ? [] : [{ latitude: point.latitude, longitude: point.longitude, country: point.country }])),
            finalView: () => viewInside(focusRef.current, container),
            paper: IK.road,
            onLanded: () => releaseIntroTiles(),
            onFlat: () => {
              releaseIntroTiles();
              container.dataset["projection"] = "mercator";
            },
            showMarkers: () => placeMarkers(current, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current),
            onFinish: () => {
              releaseIntroTiles();
              introActive.current = false;
            },
          });
          };
          // Поворот начинается, когда картинка шара уже на экране, но не позже секунды:
          // эти плитки потом закрывают шар на отдалении.
          const startIntro = () => {
            window.clearTimeout(introArm);
            current.off("idle", startIntro);
            begin();
          };
          introArm = window.setTimeout(startIntro, 1000);
          if (current.areTilesLoaded()) startIntro();
          else current.once("idle", startIntro);
        }
        setReady(true);
      });
    });
    return () => {
      cancelled = true;
      releaseIntroTiles();
      window.clearTimeout(introFallback);
      window.clearTimeout(introArm);
      stopIntro?.();
      observer.disconnect();
      setReady(false);
      mapRef.current = null;
      appliedFocus.current = null;
      if (map) openLists.get(map)?.();
      if (map) pulses.get(map)?.destroy();
      map?.remove();
    };
  }, []);

  // Путь фамилии объявлен раньше фокуса: он сам ведёт камеру, и фокус этой отрисовки уже считается применённым.
  useEffect(() => {
    const map = mapRef.current;
    const maplibre = libRef.current;
    const current = pathRef.current;
    if (!ready || !map || !maplibre || !current) return;
    appliedFocus.current = focusKey;
    const container = map.getContainer();
    return runFamilyPath({
      map,
      path: current,
      padding: () => viewInside(null, container).padding,
      reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    // focusKey читается только в момент запуска пути.
  }, [pathKey, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (appliedFocus.current === focusKey) return;
    // Интро само заканчивается на этом виде; первый перелёт не нужен.
    if (introActive.current && appliedFocus.current === null) {
      appliedFocus.current = focusKey;
      return;
    }
    const first = appliedFocus.current === null;
    appliedFocus.current = focusKey;
    const next = viewInside(focusRef.current, map.getContainer());
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.stop();
    map.flyTo({ center: next.center, zoom: next.zoom, padding: next.padding, essential: true, duration: first || reduce ? 0 : 1200 });
  }, [focusKey, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibre = libRef.current;
    if (!ready || !map || !maplibre || introActive.current) return;
    placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
  }, [pointsKey, ready]);

  useEffect(() => {
    for (const [id, entry] of markersRef.current) {
      entry.el.classList.toggle("is-selected", id === selected);
      const parent = entry.el.parentElement;
      if (parent) parent.style.zIndex = id === selected ? "3" : "";
    }
  }, [selected, ready, pointsKey]);

  return (
    <div
      ref={containerRef}
      className="world-map"
      aria-label="Карта сёл и фамилий"
      style={{ ["--ik-accent" as string]: IK.accent, ["--ik-paper" as string]: IK.road, ["--ik-ink" as string]: IK.label, ["--ik-muted" as string]: "#6B5B4A" }}
    />
  );
}
