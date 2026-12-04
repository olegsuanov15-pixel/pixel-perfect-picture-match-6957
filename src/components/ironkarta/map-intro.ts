import type { Map as MapLibreMap, Marker, PaddingOptions } from "maplibre-gl";
import { plural } from "@/lib/family-normalization";

/**
 * Интро главной карты (~4 с): глобус медленно поворачивается, камера летит к Владикавказу, где вспыхивает точка,
 * отъезжает к общему виду с переходом глобус → плоская карта, точки появляются волной от Владикавказа,
 * внизу набегает счётчик. Любое касание, прокрутка, клик или клавиша сразу показывают итоговый вид.
 */

export type IntroStats = { marks: number; countries: number };
type View = { center: [number, number]; zoom: number; padding: PaddingOptions };

export const INTRO_SEEN_KEY = "ironkarta:intro-seen";
const VLADIKAVKAZ: [number, number] = [44.68, 43.02];
const START: { center: [number, number]; zoom: number } = { center: [8, 30], zoom: 1.2 };
// Проекция задаётся один раз на всё интро: смена проекции в MapLibre перезагружает все плитки, и посреди полёта
// карта пустела. Выражение по зуму: глобус на старте (зум 1.2) и у Владикавказа (6), плоская карта на итоговом
// виде Европы (2.5–3); при отъезде с 6 глобус сам перетекает в плоскую карту.
// Плоская карта — ровно на итоговом зуме: между двумя стопами "mercator" MapLibre 5 рисует глобус.
export function introProjection(width: number) {
  return { type: ["interpolate", ["linear"], ["zoom"], 1.7, "vertical-perspective", europeZoom(width), "mercator", 5.5, "vertical-perspective"] };
}
/** Итог интро — Европа с Кавказом, где большая часть отметок. */
const EUROPE: [number, number] = [26, 47];
const europeZoom = (width: number) => (width >= 900 ? 3 : 2.5);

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

export const introStart = START;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function countLabel(marks: number, countries: number) {
  return `${marks} ${plural(marks, "отметка", "отметки", "отметок")} · ${countries} ${plural(countries, "страна", "страны", "стран")}`;
}

/** Расстояние по сфере в радианах — для порядка волны от Владикавказа. */
function arc([lng, lat]: [number, number]) {
  const rad = Math.PI / 180;
  const [lng0, lat0] = VLADIKAVKAZ;
  const h = Math.sin(((lat - lat0) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(lat0 * rad) * Math.sin(((lng - lng0) * rad) / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function runIntro({
  map,
  maplibre,
  container,
  stats,
  finalView,
  placeMarkers,
  markers,
  onFinish,
}: {
  map: MapLibreMap;
  maplibre: typeof import("maplibre-gl");
  container: HTMLElement;
  stats: IntroStats;
  finalView: () => View;
  placeMarkers: () => void;
  markers: () => Iterable<{ marker: Marker; el: HTMLElement }>;
  onFinish: () => void;
}) {
  markSeen();
  let done = false;
  const timers: number[] = [];
  let frame = 0;
  const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)));
  const moved = () => new Promise<void>((resolve) => map.once("moveend", () => resolve()));

  const counter = document.createElement("div");
  counter.className = "ik-intro-count";
  counter.setAttribute("aria-hidden", "true");
  counter.textContent = countLabel(0, 0);
  const view = finalView();
  counter.style.bottom = `${(view.padding.bottom ?? 0) + 20}px`;

  const flashEl = document.createElement("div");
  flashEl.className = "ik-flash";
  const flash = new maplibre.Marker({ element: flashEl, anchor: "center" }).setLngLat(VLADIKAVKAZ);

  const countUp = (duration: number) => {
    container.append(counter);
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const k = easeOut(t);
      counter.textContent = countLabel(Math.round(stats.marks * k), Math.round(stats.countries * k));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  const hideCounter = (delay: number) => {
    timers.push(
      window.setTimeout(() => {
        counter.classList.add("is-gone");
        timers.push(window.setTimeout(() => counter.remove(), 600));
      }, delay),
    );
  };

  const revealWave = () => {
    const list = [...markers()].sort((a, b) => arc(a.marker.getLngLat().toArray() as [number, number]) - arc(b.marker.getLngLat().toArray() as [number, number]));
    const step = Math.min(20, Math.max(10, 600 / Math.max(list.length, 1)));
    list.forEach(({ el }, index) => {
      el.style.animationDelay = `${Math.round(index * step)}ms`;
      el.classList.add("ik-appear");
      el.addEventListener("animationend", () => {
        el.classList.remove("ik-appear");
        el.style.animationDelay = "";
      }, { once: true });
    });
    container.classList.remove("is-intro");
  };

  const finish = (skipped: boolean) => {
    if (done) return;
    done = true;
    window.removeEventListener("pointerdown", skip, true);
    window.removeEventListener("wheel", skip, true);
    window.removeEventListener("touchstart", skip, true);
    window.removeEventListener("keydown", skip, true);
    if (skipped) {
      cancelAnimationFrame(frame);
      for (const id of timers) window.clearTimeout(id);
      timers.length = 0;
      map.stop();
      flash.remove();
      map.setProjection({ type: "mercator" });
      const end = finalView();
      map.jumpTo({ center: end.center, zoom: end.zoom, padding: end.padding });
      placeMarkers();
      container.classList.remove("is-intro");
      // При пропуске до счёта счётчик не показываем вовсе.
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
    // 1. Медленный поворот глобуса.
    map.easeTo({ center: [START.center[0] + 26, START.center[1] + 6], zoom: START.zoom, duration: 1200, easing: easeInOut, essential: true });
    await moved();
    if (done) return;
    // 2. Полёт к Владикавказу и вспышка.
    map.flyTo({ center: VLADIKAVKAZ, zoom: 6, duration: 1000, curve: 1.3, essential: true });
    await moved();
    if (done) return;
    flash.addTo(map);
    await wait(220);
    if (done) return;
    // 3. Отъезд к общему виду: глобус перетекает в плоскую карту по зуму.
    const end = { ...finalView(), center: EUROPE, zoom: europeZoom(container.clientWidth) };
    countUp(1500);
    map.easeTo({ center: end.center, zoom: end.zoom, padding: end.padding, duration: 1000, easing: easeInOut, essential: true });
    await moved();
    if (done) return;
    flash.remove();
    // 4. Точки волной от Владикавказа.
    placeMarkers();
    revealWave();
    hideCounter(1800);
    finish(false);
    performance.mark("ik-intro-end");
    // На итоговом виде проекция уже плоская; обычная mercator ставится, когда плитки догрузились, без видимого скачка.
    map.once("idle", () => map.setProjection({ type: "mercator" }));
  })();

  return () => {
    if (!done) finish(true);
    counter.remove();
    flash.remove();
  };
}
