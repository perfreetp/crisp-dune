import maplibregl from 'maplibre-gl';
import maplibreCss from 'maplibre-gl/dist/maplibre-gl.css?inline';
import { store } from '../store.js';
import { LEVEL_COLORS, LEVEL_NAMES, type DangerLevel } from '../types.js';
import { circlePolygon, cellPolygon, toLngLat, METER_TO_DEG, EQUATOR_METER_PER_DEG } from '../geo.js';
import { getPreset, maxReach } from '../robot/presets.js';

/** 1 真实米在地图 Mercator 单位下的等效长度(用于挤出高度) */
const HEIGHT_SCALE = METER_TO_DEG * EQUATOR_METER_PER_DEG;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * <zone-map>:警示分区地图。
 * - 可达域底图(包络圆 + 基座标记)
 * - 分区色块(fill-extrusion,按危险等级着色,高度 = 采样覆盖的 z 范围)
 * - 缩放时自动降采样(合并栅格)
 * - 作业点标记、选中高亮
 */
export class ZoneMap extends HTMLElement {
  private map!: maplibregl.Map;
  private container!: HTMLDivElement;
  private fitted = false;

  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = maplibreCss + `
      :host { display: block; position: relative; min-height: 0; }
      .map { position: absolute; inset: 0; }
      .maplibregl-popup-content { background: #1c2333; color: #e6e9f0; font: 12px/1.5 system-ui; border-radius: 6px; }
    `;
    this.container = document.createElement('div');
    this.container.className = 'map';
    root.append(style, this.container);

    const robot = getPreset(store.params.robotId);
    const r = maxReach(robot);

    this.map = new maplibregl.Map({
      container: this.container,
      style: {
        version: 8,
        sources: {},
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#0d1117' } }],
      },
      center: [0, 0],
      zoom: 18,
      pitch: 50,
      bearing: -35,
      maxZoom: 26,
      minZoom: 2,
      attributionControl: false,
      renderWorldCopies: false,
    });
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    this.map.on('load', () => {
      this.addLayers();
      this.refreshAll();
      this.fitToReach(r);
    });
    // 缩放/平移结束后按可见范围与比例尺重绘(含降采样)
    this.map.on('zoomend', () => this.refreshZones());
    this.map.on('moveend', () => this.refreshZones());

    store.on('cells-changed', () => {
      this.refreshAll();
      if (!this.fitted) this.fitToReach(maxReach(getPreset(store.params.robotId)));
    });
    store.on('slice-changed', () => this.refreshZones());
    store.on('points-changed', () => this.refreshPoints());
    store.on('selection-changed', () => {
      this.refreshPoints();
      this.refreshHighlight();
    });
  }

  private fitToReach(reach: number) {
    const d = reach * 1.15 * METER_TO_DEG;
    this.map.fitBounds([[-d, -d], [d, d]], { padding: 60, duration: 0 });
    this.fitted = true;
  }

  private addLayers() {
    const m = this.map;
    m.addSource('envelope', { type: 'geojson', data: EMPTY });
    m.addSource('zones', { type: 'geojson', data: EMPTY });
    m.addSource('points', { type: 'geojson', data: EMPTY });
    m.addSource('highlight', { type: 'geojson', data: EMPTY });

    // 可达域包络底图
    m.addLayer({
      id: 'envelope-line',
      type: 'line',
      source: 'envelope',
      paint: { 'line-color': '#3d5a80', 'line-width': 1.5, 'line-dasharray': [4, 3], 'line-opacity': 0.9 },
    });

    // 警示分区色块(3D 挤出)
    m.addLayer({
      id: 'zones',
      type: 'fill-extrusion',
      source: 'zones',
      paint: {
        'fill-extrusion-color': [
          'match', ['get', 'level'],
          0, LEVEL_COLORS[0],
          1, LEVEL_COLORS[1],
          2, LEVEL_COLORS[2],
          3, LEVEL_COLORS[3],
          '#888',
        ],
        'fill-extrusion-base': ['*', ['get', 'zLo'], HEIGHT_SCALE],
        'fill-extrusion-height': ['max', ['*', ['get', 'zHi'], HEIGHT_SCALE], ['+', ['*', ['get', 'zLo'], HEIGHT_SCALE], 0.02]],
        'fill-extrusion-opacity': 0.72,
      },
    });

    // 选中作业点所在栅格高亮
    m.addLayer({
      id: 'highlight',
      type: 'fill-extrusion',
      source: 'highlight',
      paint: {
        'fill-extrusion-color': '#00e5ff',
        'fill-extrusion-base': ['*', ['get', 'zLo'], HEIGHT_SCALE],
        'fill-extrusion-height': ['+', ['*', ['get', 'zHi'], HEIGHT_SCALE], 0.05],
        'fill-extrusion-opacity': 0.35,
      },
    });

    // 作业点
    m.addLayer({
      id: 'points-circle',
      type: 'circle',
      source: 'points',
      paint: {
        'circle-radius': ['case', ['get', 'selected'], 9, 6],
        'circle-color': [
          'match', ['get', 'level'],
          0, LEVEL_COLORS[0],
          1, LEVEL_COLORS[1],
          2, LEVEL_COLORS[2],
          3, LEVEL_COLORS[3],
          '#9aa4b2', // 不可达
        ],
        'circle-stroke-width': ['case', ['get', 'selected'], 3, 1.5],
        'circle-stroke-color': ['case', ['get', 'selected'], '#00e5ff', '#0d1117'],
      },
    });
    m.addLayer({
      id: 'points-label',
      type: 'symbol',
      source: 'points',
      layout: {
        'text-field': ['get', 'name'],
        'text-size': 11,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#e6e9f0', 'text-halo-color': '#0d1117', 'text-halo-width': 1.5 },
    });

    // 交互:点作业点选中;点色块看详情
    m.on('click', 'points-circle', (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (id) store.selectPoint(id);
    });
    m.on('click', 'zones', (e) => {
      const p = e.features?.[0]?.properties;
      if (!p || !e.lngLat) return;
      new maplibregl.Popup({ closeButton: false })
        .setLngLat(e.lngLat)
        .setHTML(
          `<b>${LEVEL_NAMES[p.level as DangerLevel] ?? '未知'}</b><br>` +
          `最小可操作度:${(p.manip * 100).toFixed(1)}%<br>` +
          `采样点:${p.count}`,
        )
        .addTo(this.map);
    });
    for (const layer of ['points-circle', 'zones']) {
      m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
    }
  }

  private refreshAll() {
    this.refreshEnvelope();
    this.refreshZones();
    this.refreshPoints();
    this.refreshHighlight();
  }

  /** 可达域底图:最大臂展包络圆 + 基座位置 */
  private refreshEnvelope() {
    const robot = getPreset(store.params.robotId);
    const r = maxReach(robot);
    const features: GeoJSON.Feature[] = [circlePolygon(0, 0, r)];
    const src = this.map.getSource<maplibregl.GeoJSONSource>('envelope');
    src?.setData({ type: 'FeatureCollection', features });
  }

  /** 当前缩放比例下的降采样倍率(2 的幂) */
  private downsampleFactor(): number {
    const zoom = this.map.getZoom();
    // MapLibre 以 512px 瓦片覆盖 360°:赤道处 78271.5 Mercator 米/像素(z=0)
    const metersPerPixel = 78271.5 / Math.pow(2, zoom) / HEIGHT_SCALE;
    const cell = store.params.cellSize;
    // 目标:合并后单元至少覆盖约 3 像素,密集处自动降采样
    let factor = 1;
    while (cell * factor < metersPerPixel * 3 && factor < 16) factor *= 2;
    return factor;
  }

  private refreshZones() {
    if (!this.map.getSource('zones')) return;
    const factor = this.downsampleFactor();
    const { cellSize } = store.params;
    const agg = store.aggregatedCells();

    type Group = { level: DangerLevel; manip: number; count: number; zLo: number; zHi: number };
    const groups = new Map<string, Group & { gix: number; giy: number }>();
    for (const c of agg.values()) {
      const gix = Math.floor(c.ix / factor);
      const giy = Math.floor(c.iy / factor);
      const key = `${gix},${giy}`;
      const g = groups.get(key);
      if (!g) {
        groups.set(key, { gix, giy, level: c.level, manip: c.minManip, count: c.count, zLo: c.zLo, zHi: c.zHi });
      } else {
        g.count += c.count;
        if (c.level > g.level) g.level = c.level;
        if (c.minManip < g.manip) g.manip = c.minManip;
        if (c.zLo < g.zLo) g.zLo = c.zLo;
        if (c.zHi > g.zHi) g.zHi = c.zHi;
      }
    }

    const size = cellSize * factor;
    const features: GeoJSON.Feature[] = [];
    for (const g of groups.values()) {
      const f = cellPolygon(g.gix, g.giy, size);
      f.properties = { level: g.level, manip: g.manip, count: g.count, zLo: g.zLo, zHi: g.zHi };
      features.push(f);
    }
    this.map.getSource<maplibregl.GeoJSONSource>('zones')?.setData({ type: 'FeatureCollection', features });
  }

  private refreshPoints() {
    if (!this.map.getSource('points')) return;
    const evals = store.evalAllPoints();
    const features: GeoJSON.Feature[] = evals.map((ev) => ({
      type: 'Feature',
      properties: {
        id: ev.point.id,
        name: ev.point.name,
        level: ev.reachable ? ev.level : -1,
        selected: ev.point.id === store.selectedPointId,
      },
      geometry: { type: 'Point', coordinates: toLngLat(ev.point.x, ev.point.y) },
    }));
    this.map.getSource<maplibregl.GeoJSONSource>('points')?.setData({ type: 'FeatureCollection', features });
  }

  /** 高亮选中作业点所在的危险色块 */
  private refreshHighlight() {
    if (!this.map.getSource('highlight')) return;
    const id = store.selectedPointId;
    if (!id) {
      this.map.getSource<maplibregl.GeoJSONSource>('highlight')?.setData(EMPTY);
      return;
    }
    const p = store.points.find((pt) => pt.id === id);
    if (!p) return;
    const ev = store.evalPoint(p);
    if (!ev.reachable || !ev.cell) {
      this.map.getSource<maplibregl.GeoJSONSource>('highlight')?.setData(EMPTY);
      return;
    }
    const { cellSize, zBinSize } = store.params;
    const f = cellPolygon(ev.cell.ix, ev.cell.iy, cellSize);
    f.properties = { zLo: ev.cell.iz * zBinSize, zHi: (ev.cell.iz + 1) * zBinSize };
    this.map.getSource<maplibregl.GeoJSONSource>('highlight')?.setData({ type: 'FeatureCollection', features: [f] });
  }
}

customElements.define('zone-map', ZoneMap);
