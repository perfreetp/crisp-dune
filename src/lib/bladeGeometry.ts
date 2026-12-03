/**
 * 叶片参数化几何：由站位表生成各段网格，提供局部坐标框架、
 * 主梁（spar）吸附投影和包围盒。纯数据计算，不依赖 PlayCanvas。
 */
import type { AABB, BladeModel, BladeStation, PickResult, Vec3 } from './types';
import { aabbFromPositions, clamp, deg2rad, lerp, rayMesh } from './math';

export interface InterpStation extends BladeStation {
  /** 剖面弦向单位向量（局部系） */
  chordDir: Vec3;
  /** 剖面厚度方向单位向量（局部系） */
  thicknessDir: Vec3;
  /** 四分之一弦点（弹性轴）位置（局部系） */
  origin: Vec3;
}

/** 线性插值站位参数（r 已排序） */
export function interpolateStation(model: BladeModel, r: number): BladeStation {
  const s = model.stations;
  const rr = clamp(r, s[0].r, s[s.length - 1].r);
  for (let i = 0; i < s.length - 1; i++) {
    if (rr >= s[i].r && rr <= s[i + 1].r) {
      const t = (rr - s[i].r) / (s[i + 1].r - s[i].r || 1);
      return {
        r: rr,
        chord: lerp(s[i].chord, s[i + 1].chord, t),
        twist: lerp(s[i].twist, s[i + 1].twist, t),
        prebend: lerp(s[i].prebend, s[i + 1].prebend, t),
        thickness: lerp(s[i].thickness, s[i + 1].thickness, t),
      };
    }
  }
  return { ...s[s.length - 1], r: rr };
}

/**
 * 叶片局部坐标系：x 沿展向（叶根 0 → 叶尖 L），y 挥舞（预弯方向），
 * z 摆振/弦向。剖面绕 x 轴按扭转角旋转，四分之一弦点落在弹性轴上。
 */
export function stationFrame(model: BladeModel, r: number): InterpStation {
  const st = interpolateStation(model, r);
  const a = deg2rad(st.twist);
  // 扭转前：弦向沿 z，厚度沿 y；绕 x 轴旋转
  const chordDir: Vec3 = [0, -Math.sin(a), Math.cos(a)];
  const thicknessDir: Vec3 = [0, Math.cos(a), Math.sin(a)];
  const origin: Vec3 = [r, st.prebend, 0];
  return { ...st, chordDir, thicknessDir, origin };
}

/**
 * 简化翼型轮廓（封闭曲线，上表面 + 下表面）。
 * c ∈ [0,1] 为弦向比例，返回该弦向位置的厚度半高比例。
 * 用 NACA 风格的厚度分布；圆头在 c=0，尖尾在 c=1。
 */
function thicknessProfile(c: number, maxThickness: number): number {
  const cc = clamp(c, 0, 1);
  // 经典 NACA 4 位厚度分布（系数）
  const yt = 5 * maxThickness * (
    0.2969 * Math.sqrt(cc) - 0.1260 * cc - 0.3516 * cc * cc +
    0.2843 * cc ** 3 - 0.1036 * cc ** 4
  );
  return yt;
}

export interface ProfilePoint {
  c: number;
  /** 厚度方向的有符号比例（相对弦长） */
  t: number;
}

/** 生成一周封闭轮廓点（上表面从前到后，下表面从后到前） */
export function airfoilOutline(samples: number, maxThickness: number): ProfilePoint[] {
  const pts: ProfilePoint[] = [];
  for (let i = 0; i <= samples; i++) {
    const c = i / samples;
    pts.push({ c, t: thicknessProfile(c, maxThickness) });
  }
  for (let i = samples - 1; i >= 1; i--) {
    const c = i / samples;
    pts.push({ c, t: -thicknessProfile(c, maxThickness) });
  }
  return pts;
}

/** 轮廓点 → 局部三维坐标。c=0.25 对齐弹性轴（四分之一弦点） */
export function profilePointToLocal(frame: InterpStation, p: ProfilePoint): Vec3 {
  const chordOffset = (p.c - 0.25) * frame.chord;
  const thickOffset = p.t * frame.chord;
  return [
    frame.origin[0],
    frame.origin[1] + frame.chordDir[1] * chordOffset + frame.thicknessDir[1] * thickOffset,
    frame.origin[2] + frame.chordDir[2] * chordOffset + frame.thicknessDir[2] * thickOffset,
  ];
}

export interface SegmentMesh {
  segmentId: string;
  positions: Float32Array;
  indices: Uint32Array;
  /** 局部系 AABB */
  box: AABB;
  /** 各展向环的 r（供拾取反查） */
  ringRs: number[];
}

/** 为一个分段生成薄壁闭合网格（环形截面沿展向放样） */
export function buildSegmentMesh(model: BladeModel, segmentId: string, rings = 8, profileSamples = 16): SegmentMesh {
  const seg = model.segments.find((s) => s.id === segmentId);
  if (!seg) throw new Error(`未知分段: ${segmentId}`);
  const outline = airfoilOutline(profileSamples, 0); // 占位，厚度按各站位实际值
  const ringCount = rings + 1;
  const n = outline.length;
  const positions = new Float32Array(ringCount * n * 3);
  const ringRs: number[] = [];
  let ptr = 0;
  for (let i = 0; i < ringCount; i++) {
    const r = lerp(seg.rStart, seg.rEnd, i / (ringCount - 1));
    ringRs.push(r);
    const frame = stationFrame(model, r);
    for (const p of outline) {
      // 用当前站位实际相对厚度替换占位
      const pp: ProfilePoint = { c: p.c, t: p.t >= 0 ? thicknessProfile(p.c, frame.thickness) : -thicknessProfile(p.c, frame.thickness) };
      const loc = profilePointToLocal(frame, pp);
      positions[ptr++] = loc[0];
      positions[ptr++] = loc[1];
      positions[ptr++] = loc[2];
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j;
      const b = i * n + (j + 1) % n;
      const c = (i + 1) * n + (j + 1) % n;
      const d = (i + 1) * n + j;
      indices.push(a, d, b, b, d, c);
    }
  }
  return {
    segmentId,
    positions,
    indices: Uint32Array.from(indices),
    box: aabbFromPositions(positions),
    ringRs,
  };
}

/** 找 r 所属分段 */
export function segmentAt(model: BladeModel, r: number): string {
  const seg = model.segments.find((s) => r >= s.rStart && r <= s.rEnd);
  return seg ? seg.id : model.segments[model.segments.length - 1].id;
}

/**
 * 把一个局部点投影到指定 r 站位的蒙皮表面（保持弦向比例，
 * 厚度方向推到上/下表面）。用于拖放落点的吸附。
 */
export function projectToSkin(model: BladeModel, r: number, hint: Vec3): Vec3 {
  const frame = stationFrame(model, r);
  // 反算 hint 相对弹性轴的弦向/厚度分量
  const dy = hint[1] - frame.origin[1];
  const dz = hint[2] - frame.origin[2];
  const chordComp = frame.chordDir[1] * dy + frame.chordDir[2] * dz;
  const thickComp = frame.thicknessDir[1] * dy + frame.thicknessDir[2] * dz;
  let c = 0.25 + chordComp / frame.chord;
  c = clamp(c, 0.02, 0.98);
  const surfaceT = thicknessProfile(c, frame.thickness) * (thickComp >= 0 ? 1 : -1);
  return profilePointToLocal(frame, { c, t: surfaceT });
}

/**
 * 投影到主梁帽缘：弦向位置取 spar.centerChord（在帽缘宽度内夹取），
 * 厚度方向推到表面，返回吸附点与上/下表面标志。
 */
export function projectToSpar(model: BladeModel, r: number, hint: Vec3): { point: Vec3; upper: boolean } {
  const frame = stationFrame(model, r);
  const dy = hint[1] - frame.origin[1];
  const dz = hint[2] - frame.origin[2];
  const thickComp = frame.thicknessDir[1] * dy + frame.thicknessDir[2] * dz;
  const upper = thickComp >= 0;
  const half = model.spar.halfWidthRatio;
  const c = clamp(model.spar.centerChord, 0.25 - half, 0.25 + half);
  const t = thicknessProfile(c, frame.thickness) * (upper ? 1 : -1);
  return { point: profilePointToLocal(frame, { c, t }), upper };
}

/** 判断局部点是否落在主梁帽缘弦向窗口内（含厚度方向外侧判定） */
export function isOverSpar(model: BladeModel, r: number, point: Vec3): boolean {
  const frame = stationFrame(model, r);
  const dy = point[1] - frame.origin[1];
  const dz = point[2] - frame.origin[2];
  const chordComp = frame.chordDir[1] * dy + frame.chordDir[2] * dz;
  const c = 0.25 + chordComp / frame.chord;
  const half = model.spar.halfWidthRatio;
  return c >= model.spar.centerChord - half && c <= model.spar.centerChord + half;
}

/**
 * 射线拾取：对每个分段网格做射线求交，返回最近交点及吸附面类型。
 * ray 为叶片局部坐标系射线。
 */
export function pickBlade(
  model: BladeModel,
  meshes: SegmentMesh[],
  ray: { origin: Vec3; dir: Vec3 },
): PickResult | null {
  let best: { mesh: SegmentMesh; t: number; point: Vec3 } | null = null;
  for (const mesh of meshes) {
    const hit = rayMesh(ray, mesh.positions, mesh.indices);
    if (hit && (!best || hit.t < best.t)) best = { mesh, t: hit.t, point: hit.point };
  }
  if (!best) return null;
  const r = clamp(best.point[0], 0, model.length);
  const overSpar = isOverSpar(model, r, best.point);
  const snapped = overSpar
    ? projectToSpar(model, r, best.point).point
    : projectToSkin(model, r, best.point);
  return {
    point: snapped,
    station: r,
    segmentId: segmentAt(model, r),
    surface: overSpar ? 'spar' : 'skin',
  };
}

/** 弹性轴（四分之一弦点连线）折线，用于显示主梁位置 */
export function sparCenterline(model: BladeModel, steps = 40): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const r = lerp(0, model.length, i / steps);
    pts.push(stationFrame(model, r).origin);
  }
  return pts;
}

/** 主梁帽缘在蒙皮上的两条展向线（上表面左右边界） */
export function sparCapLines(model: BladeModel, steps = 40): { left: Vec3[]; right: Vec3[] } {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  const half = model.spar.halfWidthRatio;
  for (let i = 0; i <= steps; i++) {
    const r = lerp(0, model.length, i / steps);
    const frame = stationFrame(model, r);
    for (const c of [model.spar.centerChord - half, model.spar.centerChord + half]) {
      const t = thicknessProfile(c, frame.thickness);
      const p = profilePointToLocal(frame, { c, t });
      (c < model.spar.centerChord ? left : right).push(p);
    }
  }
  return { left, right };
}
