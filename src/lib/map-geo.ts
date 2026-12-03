export type MapFocus = {
  latitude: number;
  longitude: number;
  spanLat: number;
  spanLon: number;
};

export function project(latitude: number, longitude: number) {
  return {
    x: ((longitude + 180) / 360) * 1000,
    y: ((85 - latitude) / 145) * 500,
  };
}

export function unproject(x: number, y: number) {
  return {
    longitude: (x / 1000) * 360 - 180,
    latitude: 85 - (y / 500) * 145,
  };
}

export function polygonPath(ring: ReadonlyArray<readonly [number, number]>) {
  return (
    ring
      .map(([latitude, longitude], index) => {
        const point = project(latitude, longitude);
        return `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      })
      .join("") + "Z"
  );
}

export function pathBounds(d: string) {
  const nums = d.match(/-?\d*\.?\d+/g);
  if (!nums || nums.length < 4) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index + 1 < nums.length; index += 2) {
    const x = Number(nums[index]);
    const y = Number(nums[index + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX) || maxX - minX < 0.4 || maxY - minY < 0.4) return null;
  const center = unproject((minX + maxX) / 2, (minY + maxY) / 2);
  return {
    ...center,
    spanLon: ((maxX - minX) / 1000) * 360,
    spanLat: ((maxY - minY) / 500) * 145,
  } satisfies MapFocus;
}

export function focusScale(focus: MapFocus, viewWidth: number, viewHeight: number, layerWidth: number, layerHeight: number) {
  const bboxWidth = focus.spanLon * (layerWidth / 360);
  const bboxHeight = focus.spanLat * (layerHeight / 145);
  if (bboxWidth <= 0 || bboxHeight <= 0) return 1;
  return Math.max(1, Math.min(160, Math.min(viewWidth / bboxWidth, viewHeight / bboxHeight) * 0.82));
}

/** Ossetia, the anchor every overview keeps in frame. */
export const OSSETIA_CENTER = { latitude: 43.0, longitude: 44.4 };

type Located = { latitude: number | null; longitude: number | null };

/** Frame points with a margin, never tighter than the minimum span. */
export function boundsFocus(points: ReadonlyArray<Located>, minSpanLat: number, minSpanLon: number, anchor?: { latitude: number; longitude: number }): MapFocus | null {
  const located = points.filter((point): point is { latitude: number; longitude: number } => point.latitude != null && point.longitude != null);
  const all = anchor ? [...located, anchor] : located;
  if (!all.length) return null;
  const lats = all.map((point) => point.latitude);
  const lons = all.map((point) => point.longitude);
  const [minLat, maxLat, minLon, maxLon] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    spanLat: Math.max((maxLat - minLat) * 1.6, minSpanLat),
    spanLon: Math.max((maxLon - minLon) * 1.6, minSpanLon),
  };
}

/**
 * Opening view for the family map: frame every visible mark together with Ossetia,
 * so the homeland is never cropped and a lone diaspora mark is still in view.
 * Without marks it frames the Caucasus.
 */
export function marksFocus(points: ReadonlyArray<Located>): MapFocus {
  return boundsFocus(points, 9, 14, OSSETIA_CENTER) as MapFocus;
}
