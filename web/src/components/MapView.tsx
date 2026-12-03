import { useCallback, useEffect, useRef, useState } from 'react';
import type { Pt } from '../lib/types';
import { cx } from '../lib/format';

export interface MapZoneGeom {
  id: string;
  code: string;
  name: string;
  polygon: Pt[];
  status?: string | null;
}

interface MapViewProps {
  plotPolygon: Pt[];
  zones: MapZoneGeom[];
  selectedZoneId?: string | null;
  onSelectZone?: (id: string) => void;
  drawMode?: 'none' | 'plot' | 'zone';
  onDrawComplete?: (poly: Pt[]) => void;
  onDrawCancel?: () => void;
  onZoneVertexChange?: (zoneId: string, polygon: Pt[]) => void;
  onPlotVertexChange?: (polygon: Pt[]) => void;
  editablePlotVertices?: boolean;
  height?: number;
  className?: string;
}

const W = 1000;
const H = 640;
const PALETTE = ['#d97706', '#059669', '#2563eb', '#dc2626', '#7c3aed', '#db2777', '#0d9488', '#ea580c', '#4f46e5', '#65a30d', '#0891b2', '#c026d3'];

type DragTarget = { kind: 'zone'; id: string; index: number } | { kind: 'plot'; index: number } | null;

function centroid(poly: Pt[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return { x: x / poly.length, y: y / poly.length };
}

function pointsAttr(poly: Pt[]): string {
  return poly.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
}

export function MapView({
  plotPolygon, zones, selectedZoneId, onSelectZone,
  drawMode = 'none', onDrawComplete, onDrawCancel,
  onZoneVertexChange, onPlotVertexChange, editablePlotVertices = false,
  height = 560, className,
}: MapViewProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const dragRef = useRef<DragTarget>(null);
  const [override, setOverride] = useState<Record<string, Pt[]>>({});
  const [plotOverride, setPlotOverride] = useState<Pt[] | null>(null);

  // 切换绘制模式时清空草稿
  useEffect(() => {
    if (drawMode === 'none') { setDraft([]); setCursor(null); }
  }, [drawMode]);

  const toMapPt = useCallback((clientX: number, clientY: number): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  }, []);

  const finishDraw = useCallback((poly: Pt[]) => {
    if (poly.length < 3) return;
    onDrawComplete?.(poly.map((p) => [Math.round(p[0]), Math.round(p[1])] as Pt));
    setDraft([]);
    setCursor(null);
  }, [onDrawComplete]);

  // 全局指针移动/抬起（顶点拖拽）
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const target = dragRef.current;
      if (!target) return;
      const p = toMapPt(e.clientX, e.clientY);
      if (!p) return;
      if (target.kind === 'zone') {
        setOverride((prev) => {
          const base = prev[target.id] || zones.find((z) => z.id === target.id)?.polygon || [];
          const next = base.map((q, i) => (i === target.index ? p : q));
          return { ...prev, [target.id]: next };
        });
      } else {
        setPlotOverride((prev) => {
          const base = prev || plotPolygon;
          return base.map((q, i) => (i === target.index ? p : q));
        });
      }
    };
    const onUp = () => {
      const target = dragRef.current;
      if (!target) return;
      if (target.kind === 'zone') {
        const poly = override[target.id];
        if (poly) onZoneVertexChange?.(target.id, poly);
      } else if (plotOverride) {
        onPlotVertexChange?.(plotOverride);
      }
      dragRef.current = null;
      setOverride({});
      setPlotOverride(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [toMapPt, zones, override, plotOverride, onZoneVertexChange, onPlotVertexChange, plotPolygon]);

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (drawMode === 'none') return;
    const p = toMapPt(e.clientX, e.clientY);
    if (!p) return;
    // 点击起点闭合
    if (draft.length >= 3 && Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]) < 26) {
      finishDraw(draft);
      return;
    }
    setDraft((d) => [...d, p]);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawMode === 'none' || dragRef.current) return;
    const p = toMapPt(e.clientX, e.clientY);
    if (p) setCursor(p);
  };

  const startVertexDrag = (e: React.PointerEvent, target: DragTarget) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = target;
  };

  const displayedPlot = plotOverride || plotPolygon;
  const drawing = drawMode !== 'none';

  return (
    <div className={cx('map-wrap', className)} style={{ height }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        className={cx('map-svg', drawing && 'is-drawing')}
        onClick={handleSvgClick}
        onPointerMove={handlePointerMove}
        onDoubleClick={() => { if (drawing && draft.length >= 3) finishDraw(draft); }}
        role="img"
        aria-label="地块与采样分区地图"
      >
        <defs>
          <pattern id="map-grid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#d8e0c8" strokeWidth="1" />
          </pattern>
          <filter id="map-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#365314" floodOpacity="0.18" />
          </filter>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="#eef3e4" />
        <rect x="0" y="0" width={W} height={H} fill="url(#map-grid)" />

        {/* 地块外边界 */}
        <polygon
          points={pointsAttr(displayedPlot)}
          fill="#cfe3b4"
          fillOpacity={0.5}
          stroke="#3f6212"
          strokeWidth={6}
          strokeLinejoin="round"
          filter="url(#map-shadow)"
        />
        {editablePlotVertices && drawMode === 'none' && displayedPlot.map((p, i) => (
          <circle
            key={`pv-${i}`}
            cx={p[0]} cy={p[1]} r={7}
            fill="#ffffff" stroke="#3f6212" strokeWidth={3}
            className="map-vertex map-vertex-plot"
            onPointerDown={(e) => startVertexDrag(e, { kind: 'plot', index: i })}
          />
        ))}

        {/* 采样分区 */}
        {zones.map((z, i) => {
          const color = PALETTE[i % PALETTE.length];
          const poly = override[z.id] || z.polygon;
          const selected = z.id === selectedZoneId;
          const c = centroid(poly);
          return (
            <g key={z.id} className="map-zone" onClick={(e) => { if (!drawing) { e.stopPropagation(); onSelectZone?.(z.id); } }}>
              <polygon
                points={pointsAttr(poly)}
                fill={color}
                fillOpacity={selected ? 0.42 : 0.22}
                stroke={color}
                strokeWidth={selected ? 4.5 : 2.4}
                strokeLinejoin="round"
                className={cx('map-zone-poly', selected && 'is-selected')}
              />
              <text x={c.x} y={c.y + 6} textAnchor="middle" className="map-zone-label" style={{ fill: '#1f2937' }}>
                {z.code}
              </text>
              {selected && drawMode === 'none' && poly.map((p, vi) => (
                <circle
                  key={`zv-${vi}`}
                  cx={p[0]} cy={p[1]} r={6.5}
                  fill="#fff" stroke={color} strokeWidth={3}
                  className="map-vertex"
                  onPointerDown={(e) => startVertexDrag(e, { kind: 'zone', id: z.id, index: vi })}
                />
              ))}
            </g>
          );
        })}

        {/* 绘制中的草稿 */}
        {drawing && draft.length > 0 && (
          <g>
            <polygon
              points={pointsAttr(cursor && draft.length >= 1 ? [...draft, cursor] : draft)}
              fill={drawMode === 'plot' ? '#3f6212' : '#2563eb'}
              fillOpacity={0.14}
              stroke={drawMode === 'plot' ? '#3f6212' : '#2563eb'}
              strokeWidth={3}
              strokeDasharray="8 6"
            />
            {draft.map((p, i) => (
              <circle key={`d-${i}`} cx={p[0]} cy={p[1]} r={i === 0 ? 8 : 5.5}
                fill={i === 0 ? '#f59e0b' : '#ffffff'} stroke={drawMode === 'plot' ? '#3f6212' : '#2563eb'} strokeWidth={2.5} />
            ))}
            {draft.length >= 3 && (
              <text x={draft[0][0]} y={draft[0][1] - 14} textAnchor="middle" className="map-hint-text">
                点击起点闭合
              </text>
            )}
          </g>
        )}
      </svg>

      {drawing && (
        <div className="map-draw-bar">
          <span className="map-draw-hint">
            {drawMode === 'plot' ? '在地图上依次点击，圈出地块边界' : '在地块内依次点击，圈出采样分区'}（双击或点起点闭合）
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft((d) => d.slice(0, -1))} disabled={draft.length === 0}>
            撤销一点
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => finishDraw(draft)} disabled={draft.length < 3}>
            闭合完成（{draft.length} 点）
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setDraft([]); onDrawCancel?.(); }}>
            取消
          </button>
        </div>
      )}
    </div>
  );
}
