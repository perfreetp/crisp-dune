/** 吊机层：桅杆、吊臂、吊钩、吊索、吊装受力线，及设备包围盒 */
import * as pc from 'playcanvas';
import type { AABB, CraneConfig, LiftPoint, Vec3 } from '../lib/types';
import { craneGeometry, forceLines, slingAngles, slingLengths } from '../lib/crane';
import { aabbCorners, transformAABB } from '../lib/math';
import { addRenderMesh, createBoxMesh, LineMesh } from './meshFactory';
import { quatFromTo, rotateByQuat } from './pcMath';

interface Beam {
  entity: pc.Entity;
  half: Vec3;
}

export class CraneLayer {
  readonly group: pc.Entity;
  private beams: Beam[] = [];
  private slingLines: LineMesh;
  private forceLineMesh: LineMesh;
  private readonly device: pc.GraphicsDevice;

  constructor(worldRoot: pc.Entity, device: pc.GraphicsDevice) {
    this.device = device;
    this.slingLines = new LineMesh(device);
    this.forceLineMesh = new LineMesh(device);
    this.group = new pc.Entity('crane');
    worldRoot.addChild(this.group);

    const steel = new pc.StandardMaterial();
    steel.diffuse.set(0.85, 0.45, 0.12);
    steel.update();
    const dark = new pc.StandardMaterial();
    dark.diffuse.set(0.3, 0.33, 0.38);
    dark.update();
    const box = createBoxMesh(device);
    // 底座、桅杆、吊臂、配重臂
    for (const name of ['base', 'mast', 'jib', 'counter']) {
      const e = new pc.Entity(name);
      addRenderMesh(e, box, name === 'jib' ? steel : dark);
      this.group.addChild(e);
      this.beams.push({ entity: e, half: [0.5, 0.5, 0.5] });
    }

    const slingMat = new pc.BasicMaterial();
    slingMat.color.set(0.25, 0.85, 1);
    slingMat.update();
    const slingEntity = new pc.Entity('slings');
    addRenderMesh(slingEntity, this.slingLines.mesh, slingMat);
    this.group.addChild(slingEntity);

    const forceMat = new pc.BasicMaterial();
    forceMat.color.set(1, 0.25, 0.3);
    forceMat.update();
    const forceEntity = new pc.Entity('forceLines');
    addRenderMesh(forceEntity, this.forceLineMesh.mesh, forceMat);
    this.group.addChild(forceEntity);
  }

  /** 把单位盒实体摆到 a-b 两点之间 */
  private placeBeam(e: pc.Entity, a: Vec3, b: Vec3, thickness: number): void {
    const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);
    e.setLocalPosition(mid[0], mid[1], mid[2]);
    // 局部 x 轴对齐到 (b-a)
    const q = quatFromTo(
      pc.Vec3.RIGHT,
      new pc.Vec3(dx / (length || 1), dy / (length || 1), dz / (length || 1)),
    );
    e.setLocalRotation(q);
    e.setLocalScale(length, thickness, thickness);
  }

  private entity(name: string): pc.Entity {
    const e = this.group.findByName(name);
    if (!e) throw new Error(`吊机实体 ${name} 不存在`);
    return e as pc.Entity;
  }

  /** 每帧更新几何，返回吊钩业务坐标与最新角度表 */
  update(
    crane: CraneConfig,
    points: LiftPoint[],
    businessToLocal: number[],
  ): { hook: Vec3; angles: Map<string, number>; lengths: Map<string, number>; boxes: Map<string, AABB> } {
    const g = craneGeometry(crane);
    this.placeBeam(this.entity('base'), [g.base[0] - 2, g.base[1], 0.15], [g.base[0] + 2, g.base[1], 0.15], 0.8);
    this.placeBeam(this.entity('mast'), g.base, g.pivot, 0.55);
    this.placeBeam(this.entity('jib'), g.pivot, g.jibTip, 0.42);
    this.placeBeam(
      this.entity('counter'),
      g.pivot,
      [g.pivot[0] - 6, g.pivot[1], g.pivot[2] + 0.6],
      0.5,
    );

    // 吊索
    const slingPairs: Array<[number, number, number, number, number, number]> = [];
    for (const p of points) {
      slingPairs.push([g.hook[0], g.hook[1], g.hook[2], p.position[0], p.position[1], p.position[2]]);
    }
    if (points.length === 0) {
      // 无吊点时画竖直参考绳
      slingPairs.push([g.jibTip[0], g.jibTip[1], g.jibTip[2], g.hook[0], g.hook[1], g.hook[2]]);
    }
    this.slingLines.update(slingPairs);

    // 吊装受力线（>2 点）
    const fl = forceLines(points, g.hook);
    this.forceLineMesh.update(fl.map(([a, b]) => [...a, ...b] as [number, number, number, number, number, number]));
    this.entity('forceLines').enabled = fl.length > 0;

    // 设备包围盒（业务空间定向盒 → 叶片局部 AABB）
    const boxes = new Map<string, AABB>();
    for (const beam of this.beams) {
      const e = beam.entity;
      const scale = e.getLocalScale();
      const half: Vec3 = [scale.x / 2, scale.y / 2, scale.z / 2];
      const local = this.businessOrientedBox(e, half, businessToLocal);
      boxes.set(e.name, local);
    }
    // 吊钩小盒
    const hookBox: AABB = {
      min: [g.hook[0] - 0.5, g.hook[1] - 0.5, g.hook[2] - 0.9],
      max: [g.hook[0] + 0.5, g.hook[1] + 0.5, g.hook[2] + 0.5],
    };
    boxes.set('hook', transformAABB(hookBox, businessToLocal));

    return {
      hook: g.hook,
      angles: slingAngles(points, g.hook),
      lengths: slingLengths(points, g.hook),
      boxes,
    };
  }

  /** 实体定向盒（业务空间）换算到叶片局部 AABB */
  private businessOrientedBox(e: pc.Entity, half: Vec3, businessToLocal: number[]): AABB {
    const pos = e.getLocalPosition();
    const rot = e.getLocalRotation();
    const corners: Vec3[] = [];
    for (const c of aabbCorners({ min: [-half[0], -half[1], -half[2]], max: half })) {
      const v = rotateByQuat(rot, new pc.Vec3(c[0], c[1], c[2])).add(pos);
      corners.push([v.x, v.y, v.z]);
    }
    // 8 角点经业务→叶片局部矩阵变换后重算 AABB（定向盒的保守包围盒）
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    const m = businessToLocal;
    for (const c of corners) {
      const x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12];
      const y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
      const z = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14];
      min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
      min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
      min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
    }
    return { min, max };
  }
}
