/** PlayCanvas 网格构建辅助：分段网格、盒体、球体、动态线 */
import * as pc from 'playcanvas';
import type { SegmentMesh } from '../lib/bladeGeometry';

/**
 * 给实体挂自定义网格渲染（1.77 的 render 组件无单 mesh 属性，
 * 必须通过 MeshInstance 赋给 meshInstances）。
 */
export function addRenderMesh(
  entity: pc.Entity,
  mesh: pc.Mesh,
  material: pc.Material,
): pc.RenderComponent {
  entity.addComponent('render');
  entity.render!.meshInstances = [new pc.MeshInstance(mesh, material, entity)];
  return entity.render!;
}

/** 由三角形索引计算逐顶点法线（平滑：同顶点累加） */
function computeNormals(positions: Float32Array, indices: ArrayLike<number>): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;
    const ux = positions[ib] - positions[ia];
    const uy = positions[ib + 1] - positions[ia + 1];
    const uz = positions[ib + 2] - positions[ia + 2];
    const vx = positions[ic] - positions[ia];
    const vy = positions[ic + 1] - positions[ia + 1];
    const vz = positions[ic + 2] - positions[ia + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const idx of [ia, ib, ic]) {
      normals[idx] += nx;
      normals[idx + 1] += ny;
      normals[idx + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
  }
  return normals;
}

export function segmentToMesh(device: pc.GraphicsDevice, seg: SegmentMesh): pc.Mesh {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(seg.positions);
  mesh.setNormals(computeNormals(seg.positions, seg.indices));
  mesh.setIndices(seg.indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** 单位立方体（边长 1，中心在原点） */
export function createBoxMesh(device: pc.GraphicsDevice): pc.Mesh {
  const mesh = new pc.Mesh(device);
  const p = [
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
  ];
  const idx = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
  ];
  mesh.setPositions(p);
  mesh.setNormals(computeNormals(Float32Array.from(p), idx));
  mesh.setIndices(idx);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** 经纬球（半径 1） */
export function createSphereMesh(device: pc.GraphicsDevice, lat = 10, lon = 14): pc.Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= lat; i++) {
    const theta = (Math.PI * i) / lat;
    for (let j = 0; j <= lon; j++) {
      const phi = (2 * Math.PI * j) / lon;
      const x = Math.sin(theta) * Math.cos(phi);
      const y = Math.cos(theta);
      const z = Math.sin(theta) * Math.sin(phi);
      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j;
      const b = a + lon + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setNormals(normals);
  mesh.setIndices(indices);
  mesh.update(pc.PRIMITIVE_TRIANGLES);
  return mesh;
}

/** 动态线段网格（成对顶点），可反复 setPositions 更新 */
export class LineMesh {
  readonly mesh: pc.Mesh;
  private readonly device: pc.GraphicsDevice;
  constructor(device: pc.GraphicsDevice) {
    this.device = device;
    this.mesh = new pc.Mesh(device);
    this.mesh.setPositions([0, 0, 0, 0, 0, 0]);
    this.mesh.update(pc.PRIMITIVE_LINES);
  }

  update(pairs: Array<[number, number, number, number, number, number]>): void {
    const positions: number[] = [];
    for (const l of pairs) positions.push(...l);
    if (positions.length === 0) positions.push(0, 0, 0, 0, 0, 0);
    this.mesh.setPositions(positions);
    this.mesh.update(pc.PRIMITIVE_LINES);
  }
}

export function makeStandardMaterial(
  color: [number, number, number],
  opts: { emissive?: [number, number, number]; opacity?: number } = {},
): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse.set(color[0], color[1], color[2]);
  if (opts.emissive) mat.emissive.set(opts.emissive[0], opts.emissive[1], opts.emissive[2]);
  if (opts.opacity !== undefined && opts.opacity < 1) {
    mat.opacity = opts.opacity;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
  }
  mat.update();
  return mat;
}
