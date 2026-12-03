/**
 * 叶片分段模型导入。支持 JSON 格式：
 * { name, length, spar:{halfWidthRatio,centerChord},
 *   stations:[{r,chord,twist,prebend,thickness}...],
 *   segments:[{id,name,rStart,rEnd}...] }
 * 校验失败时抛出带中文说明的错误。
 */
import type { BladeModel, BladeSegmentSpec, BladeStation } from './types';

function num(x: unknown, field: string): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`字段 ${field} 必须是数字`);
  return x;
}

export function parseBladeModel(jsonText: string, fileName = '导入模型'): BladeModel {
  let data: unknown;
  try {
    data = JSON.parse(jsonText);
  } catch {
    throw new Error(`${fileName} 不是合法 JSON 文件`);
  }
  if (typeof data !== 'object' || data === null) throw new Error('模型内容必须是对象');
  const d = data as Record<string, unknown>;

  const length = num(d.length, 'length');
  if (length <= 0) throw new Error('length 必须大于 0');

  if (!Array.isArray(d.stations) || d.stations.length < 2) {
    throw new Error('stations 至少需要 2 个站位');
  }
  const stations: BladeStation[] = (d.stations as Record<string, unknown>[]).map((s, i) => ({
    r: num(s.r, `stations[${i}].r`),
    chord: num(s.chord, `stations[${i}].chord`),
    twist: num(s.twist, `stations[${i}].twist`),
    prebend: num(s.prebend, `stations[${i}].prebend`),
    thickness: num(s.thickness, `stations[${i}].thickness`),
  }));
  for (let i = 1; i < stations.length; i++) {
    if (stations[i].r <= stations[i - 1].r) throw new Error('stations 的 r 必须严格递增');
    if (stations[i].chord <= 0) throw new Error('chord 必须为正');
  }

  let segments: BladeSegmentSpec[];
  if (Array.isArray(d.segments) && d.segments.length > 0) {
    segments = (d.segments as Record<string, unknown>[]).map((s, i) => ({
      id: String(s.id ?? `seg-${i + 1}`),
      name: String(s.name ?? `分段 ${i + 1}`),
      rStart: num(s.rStart, `segments[${i}].rStart`),
      rEnd: num(s.rEnd, `segments[${i}].rEnd`),
    }));
  } else {
    // 未给分段时按站位自动切分
    segments = stations.slice(0, -1).map((s, i) => ({
      id: `seg-${i + 1}`,
      name: `自动分段 ${i + 1}（${s.r}–${stations[i + 1].r} m）`,
      rStart: s.r,
      rEnd: stations[i + 1].r,
    }));
  }
  for (const s of segments) {
    if (s.rEnd <= s.rStart) throw new Error(`分段 ${s.id} 的 rEnd 必须大于 rStart`);
    if (s.rStart < 0 || s.rEnd > length) throw new Error(`分段 ${s.id} 超出叶片长度范围`);
  }

  const sparRaw = (d.spar ?? {}) as Record<string, unknown>;
  const spar = {
    halfWidthRatio: typeof sparRaw.halfWidthRatio === 'number' ? sparRaw.halfWidthRatio : 0.08,
    centerChord: typeof sparRaw.centerChord === 'number' ? sparRaw.centerChord : 0.25,
  };
  if (spar.halfWidthRatio <= 0 || spar.centerChord < 0 || spar.centerChord > 1) {
    throw new Error('spar 参数非法（halfWidthRatio>0, 0≤centerChord≤1）');
  }

  return {
    name: typeof d.name === 'string' ? d.name : fileName,
    length,
    spar,
    stations,
    segments,
  };
}
