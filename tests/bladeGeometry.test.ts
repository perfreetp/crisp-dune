import { describe, expect, it } from 'vitest';
import { createSampleBlade } from '../src/lib/sampleBlade';
import {
  airfoilOutline,
  buildSegmentMesh,
  isOverSpar,
  pickBlade,
  projectToSkin,
  projectToSpar,
  segmentAt,
  sparCenterline,
  stationFrame,
} from '../src/lib/bladeGeometry';
import { v } from '../src/lib/math';

const blade = createSampleBlade();

describe('叶片参数化几何', () => {
  it('站位插值单调且在范围内', () => {
    const st = stationFrame(blade, 20);
    expect(st.chord).toBeGreaterThan(0);
    expect(st.r).toBe(20);
    // 弦向/厚度方向单位正交
    const cd = st.chordDir;
    const td = st.thicknessDir;
    const dot = cd[1] * td[1] + cd[2] * td[2];
    expect(Math.abs(dot)).toBeLessThan(1e-9);
  });

  it('翼型轮廓闭合且厚度不超过相对厚度', () => {
    const outline = airfoilOutline(20, 0.4);
    expect(outline[0].c).toBe(0);
    const maxT = Math.max(...outline.map((p) => Math.abs(p.t)));
    expect(maxT).toBeLessThanOrEqual(0.4 * 5 * 0.2 + 1e-9);
  });

  it('每个分段网格合法：顶点、索引、包围盒', () => {
    for (const seg of blade.segments) {
      const mesh = buildSegmentMesh(blade, seg.id);
      expect(mesh.positions.length).toBeGreaterThan(0);
      expect(mesh.indices.length % 3).toBe(0);
      expect(mesh.box.max[0]).toBeGreaterThan(mesh.box.min[0]);
      // 展向落在分段范围内
      expect(mesh.box.min[0]).toBeGreaterThanOrEqual(seg.rStart - 1e-6);
      expect(mesh.box.max[0]).toBeLessThanOrEqual(seg.rEnd + 1e-6);
    }
  });

  it('主梁中心线点数与长度一致', () => {
    const line = sparCenterline(blade, 10);
    expect(line).toHaveLength(11);
    expect(line[0][0]).toBe(0);
    expect(line[10][0]).toBe(60);
  });

  it('r 归属分段', () => {
    expect(segmentAt(blade, 10)).toBe('seg-2');
    expect(segmentAt(blade, 55)).toBe('seg-6');
  });
});

describe('吸附与拾取', () => {
  it('蒙皮吸附点在对应展向站位上', () => {
    const p = projectToSkin(blade, 20, v(20, 3, 0.5));
    expect(p[0]).toBeCloseTo(20);
    const frame = stationFrame(blade, 20);
    // 吸附点不应离弹性轴超过半个弦长太多
    const dx = p[1] - frame.origin[1];
    const dz = p[2] - frame.origin[2];
    expect(Math.hypot(dx, dz)).toBeLessThan(frame.chord);
  });

  it('主梁窗口判定与帽缘投影', () => {
    const frame = stationFrame(blade, 20);
    const spar = projectToSpar(blade, 20, v(20, frame.origin[1] + 5, frame.origin[2]));
    expect(isOverSpar(blade, 20, spar.point)).toBe(true);
    const skin = projectToSkin(blade, 20, v(20, frame.origin[1], frame.origin[2] - frame.chord));
    expect(isOverSpar(blade, 20, skin)).toBe(false);
  });

  it('射线从上方打到叶片并返回分段与吸附面', () => {
    const meshes = blade.segments.map((s) => buildSegmentMesh(blade, s.id));
    // 从 +y 方向射向 r=20 附近
    const hit = pickBlade(
      blade,
      meshes,
      { origin: v(20, 30, 0), dir: v(0, -1, 0) },
    );
    expect(hit).not.toBeNull();
    expect(hit!.station).toBeGreaterThan(15);
    expect(hit!.station).toBeLessThan(30);
    expect(['spar', 'skin']).toContain(hit!.surface);
  });

  it('偏离叶片的射线不命中', () => {
    const meshes = blade.segments.map((s) => buildSegmentMesh(blade, s.id));
    expect(
      pickBlade(blade, meshes, { origin: v(20, 30, 50), dir: v(0, -1, 0) }),
    ).toBeNull();
  });
});
