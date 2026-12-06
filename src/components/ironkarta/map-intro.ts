import type { Map as MapLibreMap, PaddingOptions } from "maplibre-gl";
import { plural } from "@/lib/family-normalization";
import { FLAG, drawArcs, drawCountryLabels, drawOrigins, isPhone, runComets, type ArcSet, type Comets, type CountryLabel } from "./map-arcs";

/**
 * Интро главной карты (~9 с): глобус медленно поворачивается, камера плавно летит к Владикавказу, точка один раз
 * пульсирует, камера отъезжает к обычному виду главной и в самом конце глобус перетекает в плоскую карту.
 * Отметки проявляются одной волной от Владикавказа в WebGL-слое (без DOM-маркеров и пересчёта кластеров),
 * потом слой мягко сменяется обычными кластерами. Любое касание, прокрутка, клик или клавиша показывают итог сразу.
 */

export type IntroStats = { marks: number; countries: number };
export type IntroPoint = { longitude: number; latitude: number; country?: string };
type View = { center: [number, number]; zoom: number; padding: PaddingOptions };

export const INTRO_SEEN_KEY = "ironkarta:intro-seen";
export const introStart: { center: [number, number]; zoom: number } = { center: [4, 28], zoom: 1.2 };
const VLADIKAVKAZ: [number, number] = [44.68, 43.02];

const ROTATE_MS = 2500;
const FLY_IN_MS = 2500;
const PAUSE_MS = 1000;
const FLY_OUT_MS = 2500;
/** Доля отъезда, после которой глобус начинает перетекать в плоскую карту. */
const FLATTEN_FROM = 0.55;
/** Доля отъезда, когда камера почти остановилась и начинается волна. */
const WAVE_FROM = 0.72;
const WAVE_MS = 1500;
const BANDS = 16;
const BAND_FADE_MS = 520;
const COUNTER_HOLD_MS = 2000;
const HANDOFF_MS = 500;
const ARCS_FADE_MS = 1500;
/** Сколько подписи стран держатся после того, как долетели огоньки. */
const LABEL_HOLD_MS = 1600;

const SOURCE = "ik-intro-points";
const layerId = (band: number) => `ik-intro-band-${band}`;

/** Первый визит (или ?intro=1) и без prefers-reduced-motion. Без доступа к localStorage интро не показывается. */
export function introAllowed(replay: boolean) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (replay) return true;
  try {
    return !window.localStorage.getItem(INTRO_SEEN_KEY);
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    /* Хранилище недоступно: следующий визит просто начнётся с обычной карты. */
  }
}

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

function countLabel(marks: number, countries: number) {
  return `${marks} ${plural(marks, "отметка", "отметки", "отметок")} · ${countries} ${plural(countries, "страна", "страны", "стран")}`;
}

/** Расстояние по сфере в радианах от Владикавказа. */
export function arcFromVladikavkaz(lng: number, lat: number) {
  const rad = Math.PI / 180;
  const [lng0, lat0] = VLADIKAVKAZ;
  const h = Math.sin(((lat - lat0) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(lat0 * rad) * Math.sin(((lng - lng0) * rad) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Страны рядом со стартом: у них нет дуги, только подпись с числом. */
const HOME_COUNTRIES = new Set(["россия", "южная осетия"]);
/** Подписи только у стран, где отметок не меньше этого, чтобы не было каши. */
const LABEL_MIN = 5;

export type CountryArc = { name: string; count: number; latitude: number; longitude: number; width: number; opacity: number; label: boolean };

/**
 * Интро рисует дугу не к каждой отметке, а к каждой стране: конец дуги — среднее координат всех её отметок,
 * толщина (1,5–5 px) и яркость растут с числом отметок по логарифму. Россия и Южная Осетия — без дуги (home).
 */
export function countryArcs(points: ReadonlyArray<IntroPoint>) {
  const byCountry = new Map<string, { names: Map<string, number>; count: number; lat: number; lng: number }>();
  for (const point of points) {
    const name = point.country?.trim();
    if (!name || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) continue;
    const key = name.toLocaleLowerCase("ru").replace(/ё/g, "е");
    const entry = byCountry.get(key) ?? { names: new Map(), count: 0, lat: 0, lng: 0 };
    entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
    entry.count += 1;
    entry.lat += point.latitude;
    entry.lng += point.longitude;
    byCountry.set(key, entry);
  }
  const all = [...byCountry.entries()].map(([key, entry]) => ({
    key,
    // Написание, которое встречается чаще всего.
    name: [...entry.names.entries()].sort((a, b) => b[1] - a[1])[0]![0],
    count: entry.count,
    latitude: entry.lat / entry.count,
    longitude: entry.lng / entry.count,
  }));
  const abroad = all.filter((item) => !HOME_COUNTRIES.has(item.key));
  const max = Math.max(2, ...abroad.map((item) => item.count));
  const arcs: CountryArc[] = abroad
    .map((item) => {
      const k = Math.log(item.count) / Math.log(max);
      return { name: item.name, count: item.count, latitude: item.latitude, longitude: item.longitude, width: 1.5 + 3.5 * k, opacity: 0.55 + 0.45 * k, label: item.count >= LABEL_MIN };
    })
    .sort((a, b) => b.count - a.count);
  const home = all.filter((item) => HOME_COUNTRIES.has(item.key)).sort((a, b) => b.count - a.count);
  return { arcs, home };
}

/** Полоса волны для каждой точки: ближние к Владикавказу раньше; корень сглаживает разрыв до далёких стран. */
export function waveBands(points: IntroPoint[], bands = BANDS) {
  const arcs = points.map((point) => arcFromVladikavkaz(point.longitude, point.latitude));
  const max = Math.max(...arcs, 1e-6);
  return arcs.map((arc) => Math.min(bands - 1, Math.floor(Math.sqrt(arc / max) * bands)));
}

/*
 * Переход глобус → плоская карта в конце отъезда. Публичный setProjection пересоздаёт проекцию и перезагружает все
 * плитки (карта пустеет посреди полёта), поэтому у уже созданной проекции глобуса меняем выражение по зуму:
 * на итоговом зуме — плоская карта, на span выше — ещё глобус. Зум при отъезде меняется монотонно, так что
 * глобус перетекает в плоскую карту ровно на последнем отрезке пути. Если внутренности MapLibre окажутся другими,
 * функция вернёт false: интро останется глобусом, а плоская карта поставится в конце.
 */
type ProjectionInternals = {
  setProjection: (projection: { type: unknown }) => void;
  updateTransitions: (parameters: unknown) => void;
  recalculate: (parameters: unknown) => void;
  transitionState: number;
};
export function flattenTowards(map: MapLibreMap, finalZoom: number, span: number) {
  const projection = (map as unknown as { style?: { projection?: Partial<ProjectionInternals> } }).style?.projection;
  if (!projection || typeof projection.setProjection !== "function" || typeof projection.updateTransitions !== "function" || typeof projection.recalculate !== "function") return false;
  try {
    projection.setProjection({ type: ["interpolate", ["linear"], ["zoom"], finalZoom, "mercator", finalZoom + Math.max(0.2, span), "vertical-perspective"] });
    const parameters = { zoom: map.getZoom(), now: performance.now(), transition: { duration: 0, delay: 0 } };
    projection.updateTransitions(parameters);
    projection.recalculate(parameters);
    return projection.transitionState === 1;
  } catch {
    return false;
  }
}

export function runIntro({
  map,
  container,
  stats,
  points,
  finalView,
  paper,
  showMarkers,
  onFinish,
}: {
  map: MapLibreMap;
  container: HTMLElement;
  stats: IntroStats;
  points: IntroPoint[];
  finalView: () => View;
  paper: string;
  /** Ставит обычные маркеры и кластеры. */
  showMarkers: () => void;
  onFinish: () => void;
}) {
  markSeen();
  let done = false;
  const timers: number[] = [];
  const frames = new Set<number>();
  const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)));
  const moved = () => new Promise<void>((resolve) => map.once("moveend", () => resolve()));
  const animate = (duration: number, step: (t: number) => void) =>
    new Promise<void>((resolve) => {
      const started = performance.now();
      let id = 0;
      const tick = (now: number) => {
        frames.delete(id);
        if (done) return resolve();
        const t = Math.min(1, (now - started) / duration);
        step(t);
        if (t < 1) {
          id = requestAnimationFrame(tick);
          frames.add(id);
        } else resolve();
      };
      id = requestAnimationFrame(tick);
      frames.add(id);
    });

  const counter = document.createElement("div");
  counter.className = "ik-intro-count";
  counter.setAttribute("aria-hidden", "true");

  // Точка старта во Владикавказе: белая со свечением, WebGL-слои; появляется в паузе над городом.
  let origin: ReturnType<typeof drawOrigins> | null = null;
  const showOrigin = () => {
    if (origin) return;
    try {
      origin = drawOrigins(map, "ik-intro-origin", [{ longitude: VLADIKAVKAZ[0], latitude: VLADIKAVKAZ[1] }], { scale: isPhone() ? 1.1 : 1 });
      origin.pulse();
    } catch {
      origin = null;
    }
  };

  // Волна: точки в WebGL-слое, по слою на полосу расстояния. Прозрачность и радиус анимирует сам MapLibre
  // переходами paint-свойств с задержкой по полосе — без JS на каждом кадре и без пересчёта данных.
  const bands = waveBands(points);
  const bandStep = (WAVE_MS - BAND_FADE_MS) / (BANDS - 1);
  const addWaveLayers = () => {
    if (map.getSource(SOURCE)) return;
    map.addSource(SOURCE, {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: points.map((point, index) => ({ type: "Feature", properties: { band: bands[index] }, geometry: { type: "Point", coordinates: [point.longitude, point.latitude] } })),
      },
    });
    for (let band = 0; band < BANDS; band++) {
      map.addLayer({
        id: layerId(band),
        type: "circle",
        source: SOURCE,
        filter: ["==", ["get", "band"], band],
        paint: {
          "circle-color": FLAG.red,
          "circle-radius": 1.5,
          "circle-opacity": 0,
          "circle-stroke-color": paper,
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": 0,
        },
      });
    }
  };
  // Дуги в цветах флага от Владикавказа к местам отметок разлетаются вместе с волной, по каждой один раз
  // пролетает огонёк, потом всё гаснет.
  let arcs: ArcSet | null = null;
  let comets: Comets | null = null;
  let labels: ReturnType<typeof drawCountryLabels> | null = null;
  const countries = countryArcs(points);
  const ARC_GROUPS = 10;
  const ARC_MS = 700;
  const startArcs = () => {
    const origin = { longitude: VLADIKAVKAZ[0], latitude: VLADIKAVKAZ[1] };
    try {
      // Одна дуга на страну; на телефоне чуть толще.
      const phone = isPhone() ? 0.3 : 0;
      arcs = drawArcs(map, {
        id: "ik-intro-arcs",
        origin,
        destinations: countries.arcs.map((item) => ({ latitude: item.latitude, longitude: item.longitude, width: Math.min(5, item.width + phone), opacity: item.opacity })),
        width: 1.5,
        duration: ARC_MS,
        stagger: (WAVE_MS - ARC_MS) / (ARC_GROUPS - 1),
        groups: ARC_GROUPS,
        before: layerId(0),
        autostart: false,
        hiddenUntilStart: true,
        // Слой скрыт, пока летит камера (иначе плитки дуг нарезаются на каждом зуме); выше зума 4 плитки растягиваются.
        maxzoom: 4,
      });
    } catch {
      arcs = null;
    }
  };
  // Подписи «Испания · 140» у концов дуг (страны с ≥ LABEL_MIN отметками, если помещаются), Россия и Южная Осетия — всегда.
  const addLabels = () => {
    const list: CountryLabel[] = [
      ...countries.home.map((item, index) => ({ latitude: item.latitude, longitude: item.longitude, name: item.name, count: item.count, pinned: true, below: index > 0 })),
      ...countries.arcs.filter((item) => item.label).map((item) => ({ latitude: item.latitude, longitude: item.longitude, name: item.name, count: item.count })),
    ];
    if (!list.length) return null;
    try {
      labels = drawCountryLabels(map, "ik-intro-labels", list, { fontFamily: getComputedStyle(container).fontFamily || "sans-serif" });
    } catch {
      labels = null;
    }
    return labels;
  };
  const startWave = () => {
    arcs?.start();
    if (arcs?.lines.length) {
      const { lines, groupOf } = arcs;
      const step = (WAVE_MS - ARC_MS) / (ARC_GROUPS - 1);
      try {
        // Огонёк вылетает, когда его дуга дорисовалась.
        comets = runComets(map, { id: "ik-intro-comets", lines, loop: false, delays: groupOf.map((group) => group * step + ARC_MS), travel: [800, 1500], scale: isPhone() ? 1.15 : 1 });
      } catch {
        comets = null;
      }
    }

    for (let band = 0; band < BANDS; band++) {
      const id = layerId(band);
      if (!map.getLayer(id)) continue;
      const transition = { duration: BAND_FADE_MS, delay: Math.round(band * bandStep) };
      map.setPaintProperty(id, "circle-radius-transition", transition);
      map.setPaintProperty(id, "circle-opacity-transition", transition);
      map.setPaintProperty(id, "circle-stroke-opacity-transition", transition);
      map.setPaintProperty(id, "circle-radius", 4.5);
      map.setPaintProperty(id, "circle-opacity", 0.95);
      map.setPaintProperty(id, "circle-stroke-opacity", 1);
    }
  };
  const fadeWave = (duration: number) => {
    for (let band = 0; band < BANDS; band++) {
      const id = layerId(band);
      if (!map.getLayer(id)) continue;
      const transition = { duration, delay: 0 };
      map.setPaintProperty(id, "circle-opacity-transition", transition);
      map.setPaintProperty(id, "circle-stroke-opacity-transition", transition);
      map.setPaintProperty(id, "circle-opacity", 0);
      map.setPaintProperty(id, "circle-stroke-opacity", 0);
    }
  };
  const removeWave = () => {
    for (let band = 0; band < BANDS; band++) if (map.getLayer(layerId(band))) map.removeLayer(layerId(band));
    if (map.getSource(SOURCE)) map.removeSource(SOURCE);
  };

  const countUp = (duration: number) => {
    counter.style.bottom = `${(finalView().padding.bottom ?? 0) + 20}px`;
    counter.textContent = countLabel(0, 0);
    container.append(counter);
    void animate(duration, (t) => {
      const k = easeOutCubic(t);
      counter.textContent = countLabel(Math.round(stats.marks * k), Math.round(stats.countries * k));
    });
  };
  const hideCounter = (delay: number) => {
    timers.push(
      window.setTimeout(() => {
        counter.classList.add("is-gone");
        timers.push(window.setTimeout(() => counter.remove(), 600));
      }, delay),
    );
  };

  /**
   * Финал: огоньки долетают, подписи стран держатся LABEL_HOLD_MS, потом дуги, подписи и точка старта гаснут, а точки
   * волны сменяются обычными кластерами (DOM-кластеры раньше закрыли бы подписи). Движение карты — финал сразу.
   */
  const handOff = () => {
    const fading = arcs;
    const flying = comets;
    const dot = origin;
    const names = labels;
    let flat = false;
    const flatten = () => {
      if (flat) return;
      flat = true;
      try {
        map.setProjection({ type: "mercator" });
      } catch {
        /* Карту успели убрать со страницы. */
      }
    };
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      map.off("movestart", onMove);
      showMarkers();
      container.classList.add("is-revealing");
      container.classList.remove("is-intro");
      fadeWave(HANDOFF_MS);
      fading?.fadeOut(ARCS_FADE_MS);
      dot?.fadeOut(ARCS_FADE_MS);
      names?.fadeOut(HANDOFF_MS);
      window.setTimeout(() => {
        container.classList.remove("is-revealing");
        try {
          removeWave();
        } catch {
          /* Карту успели убрать со страницы. */
        }
      }, HANDOFF_MS + 100);
      // Обычная mercator — после того, как дуги убраны: смена проекции перенарезает все источники, и дуги дали бы
      // тяжёлый кадр. Глобус к этому моменту уже полностью плоский, на глаз смена не видна.
      window.setTimeout(() => {
        names?.remove();
        fading?.remove();
        flying?.remove();
        dot?.remove();
        flatten();
      }, ARCS_FADE_MS + 100);
    };
    // Выбор фамилии или жест: финал сразу и плоская карта (иначе на малом зуме вернулся бы глобус).
    const onMove = () => {
      reveal();
      flatten();
    };
    map.on("movestart", onMove);
    void Promise.race([flying?.done ?? Promise.resolve(), new Promise<void>((resolve) => window.setTimeout(resolve, 3000))]).then(() => {
      window.setTimeout(reveal, names ? LABEL_HOLD_MS : 0);
    });
  };

  const finish = (skipped: boolean) => {
    if (done) return;
    done = true;
    window.removeEventListener("pointerdown", skip, true);
    window.removeEventListener("wheel", skip, true);
    window.removeEventListener("touchstart", skip, true);
    window.removeEventListener("keydown", skip, true);
    if (skipped) {
      for (const id of frames) cancelAnimationFrame(id);
      for (const id of timers) window.clearTimeout(id);
      timers.length = 0;
      map.stop();
      comets?.remove();
      labels?.remove();
      origin?.remove();
      arcs?.remove();
      removeWave();
      map.setProjection({ type: "mercator" });
      const end = finalView();
      map.jumpTo({ center: end.center, zoom: end.zoom, padding: end.padding });
      container.classList.remove("is-intro", "is-revealing");
      showMarkers();
      if (counter.isConnected) {
        counter.textContent = countLabel(stats.marks, stats.countries);
        hideCounter(1200);
      }
    }
    onFinish();
  };
  function skip() {
    finish(true);
  }
  window.addEventListener("pointerdown", skip, true);
  window.addEventListener("wheel", skip, true);
  window.addEventListener("touchstart", skip, true);
  window.addEventListener("keydown", skip, true);

  performance.mark("ik-intro-start");
  void (async () => {
    addWaveLayers();
    startArcs();
    // 1. Глобус медленно поворачивается к Кавказу.
    map.easeTo({ center: [introStart.center[0] + 22, introStart.center[1] + 8], zoom: introStart.zoom, duration: ROTATE_MS, easing: easeInOutSine, essential: true });
    await moved();
    if (done) return;
    // 2. Плавный перелёт к Владикавказу; весь путь — глобус.
    map.flyTo({ center: VLADIKAVKAZ, zoom: 6, duration: FLY_IN_MS, curve: 1.25, easing: easeInOutSine, essential: true });
    await moved();
    if (done) return;
    // 3. Пауза, точка спокойно пульсирует один раз.
    showOrigin();
    await wait(PAUSE_MS);
    if (done) return;
    // 4. Отъезд к обычному виду главной; в конце глобус перетекает в плоскую карту, волна стартует, когда камера почти встала.
    performance.mark("ik-intro-flyout");
    const end = finalView();
    // Глобус начинает выпрямляться с доли FLATTEN_FROM отъезда (по зуму, с учётом easing).
    const startZoom = map.getZoom();
    flattenTowards(map, end.zoom, (startZoom - end.zoom) * (1 - easeInOutSine(FLATTEN_FROM)));
    const landed = moved();
    map.easeTo({ center: end.center, zoom: end.zoom, padding: end.padding, duration: FLY_OUT_MS, easing: easeInOutSine, essential: true });
    timers.push(
      window.setTimeout(() => {
        if (done) return;
        performance.mark("ik-intro-wave");
        startWave();
        countUp(WAVE_MS);
      }, FLY_OUT_MS * WAVE_FROM),
    );
    await landed;
    if (done) return;
    performance.mark("ik-intro-landed");
    // Подписи стран — когда камера встала: какие из них помещаются, считается по неподвижной карте.
    addLabels()?.show(450);
    // Волна заканчивается примерно через 0,8 с после остановки камеры; затем кластеры сменяют точки волны.
    await wait(FLY_OUT_MS * WAVE_FROM + WAVE_MS - FLY_OUT_MS);
    if (done) return;
    performance.mark("ik-intro-end");
    finish(false);
    handOff();
    hideCounter(COUNTER_HOLD_MS);
  })();

  return () => {
    if (!done) finish(true);
    counter.remove();
    comets?.remove();
    labels?.remove();
    origin?.remove();
  };
}
