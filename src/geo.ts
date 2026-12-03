/**
 * 本地米制坐标 → MapLibre 经纬度的换算。
 * 把作业区放在赤道上 (0,0) 附近,1m = 1e-5°,避免投影畸变。
 */
export const METER_TO_DEG = 1e-5;

/** 赤道处 1° 经度对应的米数,用于把挤出高度(米)换算到地图单位 */
export const EQUATOR_METER_PER_DEG = 111319.49;

export function toLngLat(x: number, y: number): [number, number] {
  return [x * METER_TO_DEG, y * METER_TO_DEG];
}

export function toMeters(lng: number, lat: number): [number, number] {
  return [lng / METER_TO_DEG, lat / METER_TO_DEG];
}

/** 生成以 (cx,cy) 为中心、半径 r 米的圆多边形(经纬度坐标) */
export function circlePolygon(cx: number, cy: number, r: number, segments = 96): GeoJSON.Feature<GeoJSON.Polygon> {
  const ring: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    ring.push(toLngLat(cx + r * Math.cos(a), cy + r * Math.sin(a)));
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

/** 栅格单元 → 经纬度多边形 */
export function cellPolygon(ix: number, iy: number, cellSize: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const x0 = ix * cellSize, y0 = iy * cellSize;
  const x1 = x0 + cellSize, y1 = y0 + cellSize;
  const ring = [
    toLngLat(x0, y0),
    toLngLat(x1, y0),
    toLngLat(x1, y1),
    toLngLat(x0, y1),
    toLngLat(x0, y0),
  ];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}
