import { describe, expect, it } from 'vitest';
import {
  legAnchors,
  resolvePorts,
  resolveStallDims,
} from './catalog';
import { reflowProject } from './reflow';
import { makeProject, stallIdByNo, withBackboard, withFrame } from './testHelpers';

describe('catalog 模块解析(场景 3)', () => {
  it('单开间=1 bay、双开间=2 bay 宽', () => {
    const p = makeProject();
    const single = p.stalls[stallIdByNo(p, 'N-01')];
    expect(resolveStallDims(single, p.catalog).width).toBeCloseTo(1.0);
    const d = withFrame(p, single.id, 'FR-D-R');
    expect(resolveStallDims(d.stalls[single.id], d.catalog).width).toBeCloseTo(2.0);
  });

  it('双开间恰有一个非 NONE 扩展口,单开间两侧 NONE', () => {
    const p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    expect(resolvePorts(p.stalls[sId], p.catalog)).toEqual({ left: 'NONE', right: 'NONE' });
    const d = withFrame(p, sId, 'FR-D-L');
    expect(resolvePorts(d.stalls[sId], d.catalog)).toEqual({ left: 'LEFT', right: 'NONE' });
  });

  it('带背板的双开间同时产出框架与背板', () => {
    let p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    p = withFrame(p, sId, 'FR-D-R');
    p = withBackboard(p, sId, 'BB-DOUBLE');
    const r = reflowProject(p);
    const derived = r.derivedStalls[sId];
    expect(p.stalls[sId].frameSku).toBe('FR-D-R');
    expect(derived.backboard).toBeDefined();
    expect(derived.backboard!.sku).toBe('BB-DOUBLE');
  });

  it('无背板槽/未配背板时不产出背板', () => {
    const p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    const r = reflowProject(p);
    expect(r.derivedStalls[sId].backboard).toBeUndefined();
  });
});

describe('catalog 陈列台与立柱(场景 6、8)', () => {
  it('换大进深后陈列台 footprint 进深按比例增大、宽度不变', () => {
    let p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    const before = reflowProject(p).derivedStalls[sId].displayCounter;
    p = {
      ...p,
      stalls: {
        ...p.stalls,
        [sId]: { ...p.stalls[sId], dims: { ...p.stalls[sId].dims, depth: 1.5 } },
      },
    };
    const after = reflowProject(p).derivedStalls[sId].displayCounter;
    const depthBefore = before.footprint.maxZ - before.footprint.minZ;
    const depthAfter = after.footprint.maxZ - after.footprint.minZ;
    expect(depthAfter).toBeGreaterThan(depthBefore);
    expect(after.footprint.maxX - after.footprint.minX).toBeCloseTo(
      before.footprint.maxX - before.footprint.minX,
    );
    // ratio=0.5: 1.2*0.5=0.6;1.5*0.5=0.75
    expect(depthBefore).toBeCloseTo(0.6);
    expect(depthAfter).toBeCloseTo(0.75);
  });

  it('单开间 4 柱、双开间 6 柱,背板高度随摊位高度', () => {
    let p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    let r = reflowProject(p);
    expect(r.derivedStalls[sId].legs).toHaveLength(4);

    p = withFrame(p, sId, 'FR-D-R');
    p = withBackboard(p, sId, 'BB-DOUBLE');
    r = reflowProject(p);
    expect(r.derivedStalls[sId].legs).toHaveLength(6);
    expect(r.derivedStalls[sId].backboard!.height).toBeCloseTo(
      p.stalls[sId].dims.height,
    );
  });

  it('legAnchors 落在摊位四角', () => {
    const p = makeProject();
    const sId = stallIdByNo(p, 'N-01');
    const r = reflowProject(p);
    const anchors = legAnchors(p.stalls[sId], r.derivedStalls[sId].placement, p.catalog);
    const xs = new Set(anchors.map((a) => a.x));
    const zs = new Set(anchors.map((a) => a.z));
    expect(xs.size).toBe(2);
    expect(zs.size).toBe(2);
  });
});
