/**
 * 碰撞检查：包围盒（AABB）逐段比对。
 * 所有盒子统一在叶片局部坐标系下比较——场景层负责把设备盒子
 * 用叶轮逆变换换算到局部系后传入。
 */
import type { AABB, BasketConfig, BladeModel, CollisionResult, ContactInfo, Vec3 } from './types';
import { aabbGap, aabbIntersect, dist } from './math';
import { stationFrame } from './bladeGeometry';

export interface EquipmentBox {
  name: string;
  box: AABB;
}

/**
 * 逐段包围盒比对。segmentBoxes 为叶片各分段的局部系 AABB。
 */
export function checkCollisions(
  model: BladeModel,
  segmentBoxes: Map<string, AABB>,
  equipment: EquipmentBox[],
): CollisionResult {
  const contacts: ContactInfo[] = [];
  for (const eq of equipment) {
    for (const seg of model.segments) {
      const sb = segmentBoxes.get(seg.id);
      if (!sb) continue;
      if (aabbIntersect(sb, eq.box)) {
        contacts.push({
          segmentId: seg.id,
          segmentName: seg.name,
          equipment: eq.name,
          penetration: Math.abs(Math.min(0, aabbGap(sb, eq.box))),
        });
      }
    }
  }
  return { contacts, equipmentBoxes: equipment.map((e) => ({ name: e.name, box: e.box })) };
}

/**
 * 检修吊篮平台的局部系 AABB。
 * 平台是一块水平板 + 护栏，位于叶片侧面（局部 z 正向 reach 处），
 * 高度 height 是世界 y；这里直接用局部坐标近似（锁定/未锁定都按当前帧换算）。
 */
export function basketLocalBox(basket: BasketConfig): AABB {
  const x0 = basket.station - basket.length / 2;
  const x1 = basket.station + basket.length / 2;
  const z0 = basket.reach;
  const z1 = basket.reach + basket.width;
  const y0 = basket.height;
  const y1 = basket.height + basket.guardHeight;
  return {
    min: [x0, y0, z0],
    max: [x1, y1, z1],
  };
}

/**
 * 平台与叶片的实时间隙：取平台靠叶片一侧的中点，
 * 到同展向站位蒙皮表面的最近距离。
 */
export function basketBladeGap(model: BladeModel, basket: BasketConfig): number {
  const frame = stationFrame(model, basket.station);
  // 平台内侧边线中点（局部系）
  const platformEdge: Vec3 = [basket.station, basket.height, basket.reach];
  // 同站位蒙皮在该弦向位置的表面点：取与平台同高度一侧
  const dy = platformEdge[1] - frame.origin[1];
  const dz = platformEdge[2] - frame.origin[2];
  const thickComp = frame.thicknessDir[1] * dy + frame.thicknessDir[2] * dz;
  const chordComp = frame.chordDir[1] * dy + frame.chordDir[2] * dz;
  const c = Math.min(0.98, Math.max(0.02, 0.25 + chordComp / frame.chord));
  // 简化：用弹性轴点与平台边的距离减去该处半厚，作为保守间隙
  const halfThick = frame.thickness * frame.chord * 0.5 * (thickComp >= 0 ? 1 : -1);
  const surfacePoint: Vec3 = [
    frame.origin[0],
    frame.origin[1] + frame.thicknessDir[1] * halfThick,
    frame.origin[2] + frame.thicknessDir[2] * halfThick,
  ];
  return dist(platformEdge, surfacePoint);
}

/** 接触的分段去重列表（侧栏用） */
export function contactSegments(result: CollisionResult): ContactInfo[] {
  const seen = new Set<string>();
  const out: ContactInfo[] = [];
  for (const c of result.contacts) {
    const key = `${c.segmentId}:${c.equipment}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(c);
    }
  }
  return out;
}
