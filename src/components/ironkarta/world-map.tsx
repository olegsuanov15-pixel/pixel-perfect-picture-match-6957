import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import borders from "@/data/ossetia-borders.json";
import type { MapFocus } from "@/lib/map-geo";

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

const LABEL = ["coalesce", ["get", "name:ru"], ["get", "name"]];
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
};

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

function cardHtml(point: MapPoint) {
  const title = point.city || point.family;
  const place = [point.country, point.city && point.city !== title ? point.city : ""].filter(Boolean).join(" · ");
  const href = point.id.startsWith("village:") && point.slug ? `/village/${encodeURIComponent(point.slug)}` : point.slug ? `/surname/${encodeURIComponent(point.slug)}` : "";
  const heading = href ? `<a href="${escapeHtml(href)}">${escapeHtml(title)}</a>` : escapeHtml(title);
  return `<div class="ik-card"><h3>${heading}</h3>${place ? `<p>${escapeHtml(place)}</p>` : ""}${point.note ? `<p>${escapeHtml(point.note)}</p>` : ""}</div>`;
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
  el.className = `ik-pin${point.id === selectedId ? " is-selected" : ""}`;
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.setAttribute("aria-label", point.note ? `${point.city || point.family}, ${point.note}` : point.city || point.family);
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

function makeCluster(map: MapLibreMap, maplibre: typeof import("maplibre-gl"), group: MapPoint[]) {
  const el = document.createElement("div");
  const count = group.length;
  el.className = `ik-cluster${count >= 100 ? " is-xl" : count >= 20 ? " is-lg" : ""}`;
  el.textContent = String(count);
  el.setAttribute("role", "button");
  el.tabIndex = 0;
  el.setAttribute("aria-label", `${count} точек, приблизить`);
  const open = () => {
    const bounds = new maplibre.LngLatBounds();
    for (const point of group) bounds.extend([point.longitude as number, point.latitude as number]);
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    if (Math.abs(ne.lng - sw.lng) < 1e-4 && Math.abs(ne.lat - sw.lat) < 1e-4) {
      map.flyTo({ center: bounds.getCenter(), zoom: Math.min(map.getZoom() + 3, 16) });
    } else {
      map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 700 });
    }
  };
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    open();
  });
  el.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open();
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
  for (const point of points) {
    if (point.latitude === null || point.longitude === null || seen.has(point.id)) continue;
    seen.add(point.id);
    const pixel = map.project([point.longitude, point.latitude]);
    items.push({ point, x: pixel.x, y: pixel.y });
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
  for (const group of groups) {
    if (group.members.length === 1) {
      const point = group.first;
      const el = makePin(point, selectedId, onSelect);
      const marker = new maplibre.Marker({ element: el, anchor: "center" }).setLngLat([point.longitude as number, point.latitude as number]);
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
    const el = makeCluster(map, maplibre, group.members);
    const marker = new maplibre.Marker({ element: el, anchor: "center" }).setLngLat([lng / group.members.length, lat / group.members.length]);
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
}: {
  selected?: string;
  onSelect?: (point: MapPoint) => void;
  points?: MapPoint[];
  showPopup?: boolean;
  focus?: MapFocus | null;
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
  const [ready, setReady] = useState(false);
  focusRef.current = focus;
  onSelectRef.current = onSelect;
  showPopupRef.current = showPopup;
  selectedRef.current = selected;
  pointsRef.current = points;
  const focusKey = focus ? `${focus.latitude},${focus.longitude},${focus.spanLat},${focus.spanLon}` : "";
  const pointsKey = points.map((point) => `${point.id}:${point.latitude}:${point.longitude}:${point.family}:${point.note ?? ""}`).join("|");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: MapLibreMap | null = null;
    let cancelled = false;
    const observer = new ResizeObserver(() => map?.resize());
    observer.observe(container);
    void import("maplibre-gl").then((maplibre) => {
      if (cancelled || !containerRef.current) return;
      libRef.current = maplibre;
      const start = viewInside(focusRef.current, container);
      map = new maplibre.Map({
        container,
        style: STYLE,
        center: start.center,
        zoom: start.zoom,
        attributionControl: false,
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
      try {
        placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
      } catch (error) {
        console.error(error);
      }
      map.on("load", () => {
        if (cancelled || !map) return;
        try {
          applyIronkartaStyle(map);
          addBorders(map);
        } catch (error) {
          console.error(error);
        }
        placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
        map.on("zoomend", () => {
          if (!map) return;
          placeMarkers(map, maplibre, pointsRef.current, selectedRef.current, showPopupRef.current, onSelectRef.current, markersRef.current);
        });
        setReady(true);
      });
    });
    return () => {
      cancelled = true;
      observer.disconnect();
      setReady(false);
      mapRef.current = null;
      appliedFocus.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (appliedFocus.current === focusKey) return;
    const first = appliedFocus.current === null;
    appliedFocus.current = focusKey;
    const next = viewInside(focusRef.current, map.getContainer());
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.stop();
    map.flyTo({ center: next.center, zoom: next.zoom, padding: next.padding, essential: true, duration: first || reduce ? 0 : 800 });
  }, [focusKey, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibre = libRef.current;
    if (!ready || !map || !maplibre) return;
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
