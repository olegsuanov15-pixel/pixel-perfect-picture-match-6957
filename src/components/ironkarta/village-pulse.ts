import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";

/*
 * Тихая пульсация живых сёл в WebGL, без DOM. От отдельной точки расходится светло-зелёное кольцо:
 * радиус растёт примерно в 2,8 раза и гаснет, цикл 3,2 с. Чтобы точки пульсировали не синхронно,
 * каждая попадает в одну из BUCKETS фаз (по своему id); у каждой фазы свой circle-слой с постоянными
 * радиусом и прозрачностью, которые меняются раз в кадр. Постоянные значения — это uniforms шейдера,
 * поэтому кадр не перестраивает данные слоя. Анимируются только точки в видимой области; при
 * prefers-reduced-motion и на скрытой вкладке пульсации нет.
 */

export const PULSE_COLOR = "#7FB36F";
const SOURCE = "ik-village-pulse";
const BUCKETS = 10;
const PERIOD = 3200;
/** Радиус точки живого села (метка 14 px) и во сколько раз растёт кольцо. */
const BASE = 7;
const GROW = 2.8;
/** Не чаще ~30 кадров в секунду: кольцу хватает, а кадр карты остаётся в бюджете. */
const FRAME = 33;

export type PulsePoint = { id: string; longitude: number; latitude: number };

const layerId = (bucket: number) => `${SOURCE}-${bucket}`;

/** Стабильная «случайная» фаза точки: одна и та же при перерисовке маркеров. */
export function pulseBucket(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0) % BUCKETS;
}

/** Радиус и прозрачность кольца фазы `bucket` в момент `now`. */
export function pulseFrame(now: number, bucket: number) {
  const f = (now / PERIOD + bucket / BUCKETS) % 1;
  const fade = 1 - f;
  return { radius: BASE * (1 + (GROW - 1) * f), fill: 0.38 * fade * fade, stroke: fade };
}

export function createVillagePulse(map: MapLibreMap) {
  const reduce =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let all: PulsePoint[] = [];
  let visible = 0;
  let ready = false;
  let raf = 0;
  let last = 0;

  const install = () => {
    if (ready || reduce || map.getSource(SOURCE)) return;
    map.addSource(SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    for (let bucket = 0; bucket < BUCKETS; bucket++)
      map.addLayer({
        id: layerId(bucket),
        type: "circle",
        source: SOURCE,
        filter: ["==", ["get", "bucket"], bucket],
        paint: {
          "circle-color": PULSE_COLOR,
          "circle-opacity": 0,
          "circle-radius": BASE,
          "circle-stroke-color": PULSE_COLOR,
          "circle-stroke-width": 2,
          "circle-stroke-opacity": 0,
        },
      });
    ready = true;
    refresh();
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (now - last < FRAME) return;
    last = now;
    for (let bucket = 0; bucket < BUCKETS; bucket++) {
      const frame = pulseFrame(now, bucket);
      const id = layerId(bucket);
      map.setPaintProperty(id, "circle-radius", frame.radius);
      map.setPaintProperty(id, "circle-opacity", frame.fill);
      map.setPaintProperty(id, "circle-stroke-opacity", frame.stroke);
    }
  };

  const run = () => {
    const should = ready && visible > 0 && !document.hidden;
    if (should && !raf) raf = requestAnimationFrame(tick);
    if (!should && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  /** Только точки в видимой области (с запасом на размер кольца). */
  function refresh() {
    if (!ready) return;
    const bounds = map.getBounds();
    const inside = all.filter((point) => bounds.contains([point.longitude, point.latitude]));
    visible = inside.length;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: inside.map((point) => ({
        type: "Feature",
        properties: { bucket: pulseBucket(point.id) },
        geometry: { type: "Point", coordinates: [point.longitude, point.latitude] },
      })),
    });
    run();
  }

  const onVisibility = () => run();
  map.on("moveend", refresh);
  document.addEventListener("visibilitychange", onVisibility);

  return {
    /** Слои пульсации — поверх слоёв карты; вызывается после того, как карта добавила свои слои. */
    install,
    /** Отдельные точки живых сёл, которые сейчас стоят на карте (не кластеры). */
    setPoints(points: PulsePoint[]) {
      all = points;
      refresh();
    },
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      map.off("moveend", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
