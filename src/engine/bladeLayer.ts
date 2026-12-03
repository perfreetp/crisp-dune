/** 叶片层：分段网格、主梁显示、拾取吸附、吊点实体与拖拽 */
import * as pc from 'playcanvas';
import type { LiftPoint, PickResult, Vec3 } from '../lib/types';
import {
  buildSegmentMesh,
  pickBlade,
  sparCapLines,
  sparCenterline,
  type SegmentMesh,
} from '../lib/bladeGeometry';
import { dist, sub, type Ray } from '../lib/math';
import { addRenderMesh, createSphereMesh, LineMesh, segmentToMesh } from './meshFactory';
import { store } from '../lib/store.svelte';

const POINT_COLORS: Record<LiftPoint['type'], [number, number, number]> = {
  main: [1.0, 0.55, 0.12],
  aux: [0.2, 0.72, 0.92],
  guide: [0.95, 0.85, 0.32],
};

interface SegmentEntry {
  entity: pc.Entity;
  material: pc.StandardMaterial;
  mesh: SegmentMesh;
  center: Vec3;
}

export class BladeLayer {
  readonly rotorRoot: pc.Entity;
  private readonly bladeGroup: pc.Entity;
  private readonly device: pc.GraphicsDevice;
  private segmentEntries = new Map<string, SegmentEntry>();
  private segmentMeshes: SegmentMesh[] = [];
  private pointEntries = new Map<string, pc.Entity>();
  private pointMaterials = new Map<string, pc.StandardMaterial>();
  private sphereMesh: pc.Mesh;
  private hoverEntity: pc.Entity;
  private draggingId: string | null = null;

  constructor(private readonly worldRoot: pc.Entity, device: pc.GraphicsDevice) {
    this.device = device;
    this.rotorRoot = new pc.Entity('rotorRoot');
    this.bladeGroup = new pc.Entity('bladeGroup');
    this.rotorRoot.addChild(this.bladeGroup);
    worldRoot.addChild(this.rotorRoot);

    this.sphereMesh = createSphereMesh(this.device);
    const hoverMat = new pc.BasicMaterial();
    hoverMat.color.set(0.4, 1, 0.65, 0.55);
    hoverMat.blendType = pc.BLEND_NORMAL;
    hoverMat.update();
    this.hoverEntity = new pc.Entity('hover');
    addRenderMesh(this.hoverEntity, this.sphereMesh, hoverMat);
    this.hoverEntity.setLocalScale(0.7, 0.7, 0.7);
    this.hoverEntity.enabled = false;
    this.bladeGroup.addChild(this.hoverEntity);
  }

  /** 业务空间（worldRoot 局部）射线 → 叶片局部射线 */
  private toLocalRay(ray: Ray): Ray {
    const w = this.worldRoot.getWorldTransform();
    const rInv = this.rotorRoot.getWorldTransform().clone().invert();
    const m = rInv.mul(w);
    const o = m.transformPoint(new pc.Vec3(ray.origin[0], ray.origin[1], ray.origin[2]));
    // 方向向量：用差两点的方式消去平移
    const dStart = m.transformPoint(pc.Vec3.ZERO);
    const dEnd = m.transformPoint(new pc.Vec3(ray.dir[0], ray.dir[1], ray.dir[2]));
    const d0 = dEnd.sub(dStart);
    const origin: Vec3 = [o.x, o.y, o.z];
    const d: Vec3 = [d0.x, d0.y, d0.z];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return { origin, dir: [d[0] / l, d[1] / l, d[2] / l] };
  }

  /** 业务射线拾取叶片（带主梁/蒙皮吸附） */
  pick(ray: Ray): PickResult | null {
    if (this.segmentMeshes.length === 0) return null;
    const local = this.toLocalRay(ray);
    return pickBlade(store.blade, this.segmentMeshes, local);
  }

  /** 业务射线是否命中某个吊点球体 */
  pickPoint(ray: Ray): string | null {
    const local = this.toLocalRay(ray);
    let best: { id: string; t: number } | null = null;
    for (const p of store.scheme.points) {
      // 射线与球（半径 1.1 m）求交
      const oc = sub(local.origin, p.position);
      const b = oc[0] * local.dir[0] + oc[1] * local.dir[1] + oc[2] * local.dir[2];
      const c = dist(oc, [0, 0, 0]) ** 2 - 1.1 ** 2;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && (!best || t < best.t)) best = { id: p.id, t };
    }
    return best?.id ?? null;
  }

  loadBlade(): void {
    for (const child of [...this.bladeGroup.children]) {
      if (child !== this.hoverEntity) child.destroy();
    }
    this.segmentEntries.clear();
    this.pointEntries.clear();
    this.pointMaterials.clear();
    this.segmentMeshes = [];

    const model = store.blade;
    model.segments.forEach((seg, i) => {
      const mesh = buildSegmentMesh(model, seg.id);
      this.segmentMeshes.push(mesh);
      const hue = i / model.segments.length;
      const color = this.hsl(hue * 0.55 + 0.55, 0.5, 0.55);
      const material = new pc.StandardMaterial();
      material.diffuse.set(...color);
      material.opacity = 0.92;
      material.blendType = pc.BLEND_NORMAL;
      material.update();
      const entity = new pc.Entity(seg.id);
      addRenderMesh(entity, segmentToMesh(this.device, mesh), material);
      this.bladeGroup.addChild(entity);
      const cx = (mesh.box.min[0] + mesh.box.max[0]) / 2;
      const cy = (mesh.box.min[1] + mesh.box.max[1]) / 2;
      const cz = (mesh.box.min[2] + mesh.box.max[2]) / 2;
      this.segmentEntries.set(seg.id, { entity, material, mesh, center: [cx, cy, cz] });
    });

    // 主梁：弹性轴中心线 + 两条帽缘边线
    const lineMat = new pc.BasicMaterial();
    lineMat.color.set(1, 0.85, 0.35);
    lineMat.update();
    const capMat = new pc.BasicMaterial();
    capMat.color.set(1, 0.45, 0.2);
    capMat.update();

    const center = sparCenterline(model);
    const caps = sparCapLines(model);
    const toPairs = (pts: Vec3[]): Array<[number, number, number, number, number, number]> =>
      pts.slice(0, -1).map((p, i) => [...p, ...pts[i + 1]] as [number, number, number, number, number, number]);

    for (const [pts, mat] of [[center, lineMat], [caps.left, capMat], [caps.right, capMat]] as const) {
      const lm = new LineMesh(this.device);
      lm.update(toPairs(pts));
      const e = new pc.Entity('sparLine');
      addRenderMesh(e, lm.mesh, mat);
      this.bladeGroup.addChild(e);
    }
  }

  private hsl(h: number, s: number, l: number): [number, number, number] {
    // 简易 HSL→RGB
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => {
      const k = (n + h * 12) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return [f(0), f(8), f(4)];
  }

  /** 每帧同步吊点实体（增删、位置、颜色、选中态） */
  syncPoints(): void {
    const ids = new Set(store.scheme.points.map((p) => p.id));
    for (const [id, e] of this.pointEntries) if (!ids.has(id)) { e.destroy(); this.pointEntries.delete(id); this.pointMaterials.delete(id); }

    for (const p of store.scheme.points) {
      let entity = this.pointEntries.get(p.id);
      let material = this.pointMaterials.get(p.id);
      if (!entity || !material) {
        material = new pc.StandardMaterial();
        material.update();
        entity = new pc.Entity(`point-${p.id}`);
        addRenderMesh(entity, this.sphereMesh, material);
        this.bladeGroup.addChild(entity);
        this.pointEntries.set(p.id, entity);
        this.pointMaterials.set(p.id, material);
      }
      entity.setLocalPosition(p.position[0], p.position[1], p.position[2]);
      const selected = store.selectedPointId === p.id;
      const scale = selected ? 1.35 : 1;
      entity.setLocalScale(scale, scale, scale);
      const base = POINT_COLORS[p.type];
      if (p.angleInvalid) {
        material.diffuse.set(0.9, 0.12, 0.1);
        material.emissive.set(0.75, 0.05, 0.03);
      } else if (selected) {
        material.diffuse.set(...base);
        material.emissive.set(base[0] * 0.6, base[1] * 0.6, base[2] * 0.6);
      } else {
        material.diffuse.set(...base);
        material.emissive.set(0, 0, 0);
      }
      material.update();
    }
  }

  setHover(pick: PickResult | null): void {
    if (!pick) {
      this.hoverEntity.enabled = false;
      return;
    }
    this.hoverEntity.enabled = true;
    this.hoverEntity.setLocalPosition(pick.point[0], pick.point[1], pick.point[2]);
  }

  startDragPoint(id: string): void {
    this.draggingId = id;
  }

  /** 拖拽中：返回是否仍在叶片上 */
  dragPoint(ray: Ray): boolean {
    if (!this.draggingId) return false;
    const pick = this.pick(ray);
    if (pick) {
      store.updatePoint(this.draggingId, pick);
      return true;
    }
    return false;
  }

  endDrag(): void {
    this.draggingId = null;
  }

  get isDragging(): boolean {
    return this.draggingId !== null;
  }

  /** 碰撞分段高亮（红色自发光），其余恢复 */
  setHighlights(segmentIds: Set<string>): void {
    for (const [id, entry] of this.segmentEntries) {
      if (segmentIds.has(id)) {
        entry.material.emissive.set(0.85, 0.12, 0.05);
      } else {
        entry.material.emissive.set(0, 0, 0);
      }
      entry.material.update();
    }
  }

  /** 分段中心（叶片局部）→ 引擎世界坐标，供相机聚焦 */
  segmentWorldCenter(id: string): pc.Vec3 | null {
    const entry = this.segmentEntries.get(id);
    if (!entry) return null;
    const local = new pc.Vec3(entry.center[0], entry.center[1], entry.center[2]);
    const business = this.bladeGroup.getWorldTransform().transformPoint(local);
    return this.worldRoot.getWorldTransform().transformPoint(business);
  }

  setAzimuth(deg: number): void {
    this.rotorRoot.setLocalEulerAngles(0, 0, deg);
  }

  /** 业务坐标 → 叶片局部 的 4x4 列主序矩阵（碰撞盒换算用） */
  businessToLocalMatrix(): number[] {
    const w = this.worldRoot.getWorldTransform();
    const rInv = this.rotorRoot.getWorldTransform().clone().invert();
    return Array.from(rInv.mul(w).data) as number[];
  }

  get segmentBoxes(): Map<string, import('../lib/types').AABB> {
    const m = new Map();
    for (const [id, e] of this.segmentEntries) m.set(id, e.mesh.box);
    return m;
  }
}
