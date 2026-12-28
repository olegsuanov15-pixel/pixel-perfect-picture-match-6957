import type { Map as MapLibreMap, PaddingOptions } from "maplibre-gl";
import { plural } from "@/lib/family-normalization";
import { HOME_COUNTRIES, countryStats } from "@/lib/map-countries";
import { FLAG, drawArcs, drawOrigins, isPhone, runComets, type ArcSet, type Comets } from "./map-arcs";

/**
 * Интро главной карты (~4,5 с, при каждом открытии общего вида главной): глобус медленно поворачивается, камера плавно летит к Владикавказу, точка один раз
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

// Решение владельца 10.12.2026: интро при каждом открытии, не дольше ~4–5 с.
const ROTATE_MS = 700;
const FLY_IN_MS = 1200;
const PAUSE_MS = 300;
const FLY_OUT_MS = 1400;
const WAVE_MS = 900;
const BANDS = 16;
const BAND_FADE_MS = 400;
const COUNTER_HOLD_MS = 2000;
const HANDOFF_MS = 500;
const ARCS_FADE_MS = 800;

const SOURCE = "ik-intro-points";
const layerId = (band: number) => `ik-intro-band-${band}`;

/** При каждом открытии, кроме prefers-reduced-motion. replay (?intro=1) оставлен для ссылок, интро и так покажется. */
export function introAllowed(_replay: boolean) {
  return typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

export type CountryArc = { name: string; count: number; latitude: number; longitude: number; width: number; opacity: number };

/**
 * Интро рисует дугу не к каждой отметке, а к каждой стране: конец дуги — среднее координат всех её отметок,
 * толщина (1,5–5 px) и яркость растут с числом отметок по логарифму. Россия и Южная Осетия — без дуги.
 */
export function countryArcs(points: ReadonlyArray<IntroPoint>): CountryArc[] {
  const abroad = countryStats(points).filter((item) => !HOME_COUNTRIES.has(item.key));
  const max = Math.max(2, ...abroad.map((item) => item.count));
  return abroad.map((item) => {
    const k = Math.log(item.count) / Math.log(max);
    return { name: item.name, count: item.count, latitude: item.latitude, longitude: item.longitude, width: 1.5 + 3.5 * k, opacity: 0.55 + 0.45 * k };
  });
}

/** Полоса волны для каждой точки: ближние к Владикавказу раньше; корень сглаживает разрыв до далёких стран. */
export function waveBands(points: IntroPoint[], bands = BANDS) {
  const arcs = points.map((point) => arcFromVladikavkaz(point.longitude, point.latitude));
  const max = Math.max(...arcs, 1e-6);
  return arcs.map((arc) => Math.min(bands - 1, Math.floor(Math.sqrt(arc / max) * bands)));
}

/*
 * Переход глобус → плоская карта, когда камера уже стоит. Публичный setProjection пересоздаёт проекцию и
 * перезагружает все плитки (шар пустеет), поэтому у уже созданной проекции меняем выражение по зуму:
 * на итоговом зуме — плоская карта, чуть выше — ещё глобус. Если внутренности MapLibre окажутся другими,
 * функция вернёт false: плоская карта поставится обычным путём уже после дуг.
 */
type ProjectionInternals = {
  setProjection: (projection: { type: unknown }) => void;
  updateTransitions: (parameters: unknown) => void;
  recalculate: (parameters: unknown) => void;
  transitionState: number;
};
function projectionOf(map: MapLibreMap) {
  return (map as unknown as { style?: { projection?: Partial<ProjectionInternals> } }).style?.projection;
}

function applyProjection(map: MapLibreMap, type: unknown) {
  const projection = projectionOf(map);
  if (!projection || typeof projection.setProjection !== "function" || typeof projection.updateTransitions !== "function" || typeof projection.recalculate !== "function") return false;
  projection.setProjection({ type });
  const parameters = { zoom: map.getZoom(), now: performance.now(), transition: { duration: 0, delay: 0 } };
  projection.updateTransitions(parameters);
  projection.recalculate(parameters);
  // У mercator transitionState равен 0, у полного шара — 1. Любое значение между ними
  // на секунду рисует обратную сторону: обрезка шара в этот миг выключена.
  const state = projection.transitionState;
  return state === 0 || state === 1;
}

export function flattenTowards(map: MapLibreMap, finalZoom: number, span: number) {
  try {
    return applyProjection(map, ["interpolate", ["linear"], ["zoom"], finalZoom, "mercator", finalZoom + Math.max(0.2, span), "vertical-perspective"]);
  } catch {
    return false;
  }
}

/** Закрепляет плоскую карту без публичного setProjection: тот перезагружает все плитки и на миг оставляет шар пустым. */
function lockMercator(map: MapLibreMap) {
  try {
    return applyProjection(map, "mercator");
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
  onFlat,
  showMarkers,
  onFinish,
  onLanded,
}: {
  map: MapLibreMap;
  container: HTMLElement;
  stats: IntroStats;
  points: IntroPoint[];
  finalView: () => View;
  paper: string;
  /** Карта стала плоской (конец интро или пропуск). */
  onFlat?: () => void;
  /** Ставит обычные маркеры и кластеры. */
  showMarkers: () => void;
  onFinish: () => void;
  /** Камера встала на конечный вид: дальше нужны обычные плитки (см. capIntroTiles в world-map.tsx). */
  onLanded?: () => void;
}) {
  markSeen();
  let done = false;
  // Карту убрали со страницы (уход с главной): отложенные шаги финала больше не трогают её.
  let disposed = false;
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
          "circle-pitch-alignment": "map",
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
  const countries = countryArcs(points);
  const ARC_GROUPS = 4;
  const ARC_MS = 700;
  const startArcs = () => {
    const origin = { longitude: VLADIKAVKAZ[0], latitude: VLADIKAVKAZ[1] };
    try {
      // Одна дуга на страну; на телефоне чуть толще.
      const phone = isPhone() ? 0.3 : 0;
      arcs = drawArcs(map, {
        id: "ik-intro-arcs",
        origin,
        destinations: countries.map((item) => ({ latitude: item.latitude, longitude: item.longitude, width: Math.min(5, item.width + phone), opacity: item.opacity })),
        width: 1.5,
        duration: ARC_MS,
        stagger: (WAVE_MS - ARC_MS) / (ARC_GROUPS - 1),
        groups: ARC_GROUPS,
        segments: 24,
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
   * Финал: огоньки долетают, потом дуги и точка старта гаснут, а точки волны сменяются обычным видом карты
   * (на общем виде — метками стран). Движение карты — финал сразу.
   */
  const handOff = () => {
    const fading = arcs;
    const flying = comets;
    const dot = origin;
    let flat = false;
    const flatten = () => {
      if (flat) return;
      flat = true;
      try {
        if (!lockMercator(map)) map.setProjection({ type: "mercator" });
        onFlat?.();
      } catch {
        /* Карту успели убрать со страницы. */
      }
    };
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      map.off("movestart", onMove);
      container.classList.add("is-revealing");
      container.classList.remove("is-intro");
      fadeWave(HANDOFF_MS);
      fading?.fadeOut(ARCS_FADE_MS);
      dot?.fadeOut(ARCS_FADE_MS);
      timers.push(
        window.setTimeout(() => {
          container.classList.remove("is-revealing");
          try {
            removeWave();
          } catch {
            /* Карту успели убрать со страницы. */
          }
        }, HANDOFF_MS + 100),
      );
      // Плоская карта закрепляется, когда дуги уже убраны: пока они на экране, смена проекции перенарезает их плитки.
      timers.push(
        window.setTimeout(() => {
          fading?.remove();
          flying?.remove();
          dot?.remove();
          flatten();
        }, ARCS_FADE_MS + 100),
      );
    };
    // Выбор фамилии или жест: финал сразу и плоская карта (иначе на малом зуме вернулся бы глобус).
    const onMove = () => {
      reveal();
      flatten();
    };
    map.on("movestart", onMove);
    void Promise.race([flying?.done ?? Promise.resolve(), new Promise<void>((resolve) => window.setTimeout(resolve, 300))]).then(() => {
      if (!disposed) reveal();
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
      origin?.remove();
      arcs?.remove();
      removeWave();
      map.setProjection({ type: "mercator" });
      onFlat?.();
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
    // 1. Глобус медленно поворачивается к Кавказу. Точки не создаём, пока шар летит:
    // на смеси проекций MapLibre секунду рисует отметки с обратной стороны.
    map.easeTo({ center: [introStart.center[0] + 22, introStart.center[1] + 8], zoom: introStart.zoom, duration: ROTATE_MS, easing: easeInOutSine, essential: true });
    await moved();
    if (done) return;
    // 2. Плавный перелёт к Владикавказу; весь путь — глобус.
    map.flyTo({ center: VLADIKAVKAZ, zoom: 6, duration: FLY_IN_MS, curve: 1.25, easing: easeInOutSine, essential: true });
    await moved();
    if (done) return;
    // 3. Короткая пауза, точка пульсирует один раз. Подробные плитки Осетии догружаются на отъезде:
    // ждать их здесь значит остановить шар посреди ролика.
    showOrigin();
    await wait(PAUSE_MS);
    if (done) return;
    // 4. Отъезд. Проекцию по дороге не мешаем: смесь шара и плоской карты на секунду показывает обратную сторону.
    // Плоской карта становится уже стоя, и только потом появляются отметки.
    performance.mark("ik-intro-flyout");
    const end = finalView();
    const landed = moved();
    map.easeTo({ center: end.center, zoom: end.zoom, padding: end.padding, duration: FLY_OUT_MS, easing: easeInOutSine, essential: true });
    await landed;
    if (done) return;
    performance.mark("ik-intro-landed");
    onLanded?.();
    const tilesBack = map.areTilesLoaded() ? Promise.resolve() : new Promise<void>((resolve) => map.once("idle", () => resolve()));
    await Promise.race([tilesBack, wait(300)]);
    if (done) return;
    if (!lockMercator(map)) map.setProjection({ type: "mercator" });
    onFlat?.();
    addWaveLayers();
    startArcs();
    showMarkers();
    await wait(40);
    if (done) return;
    performance.mark("ik-intro-wave");
    startWave();
    countUp(WAVE_MS);
    await wait(WAVE_MS);
    if (done) return;
    performance.mark("ik-intro-end");
    finish(false);
    handOff();
    hideCounter(COUNTER_HOLD_MS);
  })();

  // Вызывается до map.remove(): карта ещё жива, слои интро убираются, отложенные шаги отменяются.
  return () => {
    if (!done) finish(true);
    disposed = true;
    for (const id of frames) cancelAnimationFrame(id);
    for (const id of timers) window.clearTimeout(id);
    timers.length = 0;
    counter.remove();
    try {
      comets?.remove();
      origin?.remove();
      arcs?.remove();
      removeWave();
    } catch {
      /* Слои уже убраны. */
    }
  };
}
