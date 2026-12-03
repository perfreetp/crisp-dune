/** 主场景：组装 PlayCanvas、拾取/拖拽交互、逐帧碰撞校核与视角跳转 */
import * as pc from 'playcanvas';
import type { PointType } from '../lib/types';
import type { Ray } from '../lib/math';
import { checkCollisions, basketBladeGap } from '../lib/collision';
import { store } from '../lib/store.svelte';
import { SceneBase } from './sceneBase';
import { OrbitCamera } from './orbitCamera';
import { BladeLayer } from './bladeLayer';
import { CraneLayer } from './craneLayer';
import { BasketLayer } from './basketLayer';

export class PickScene extends SceneBase {
  private camera: pc.Entity;
  private orbit: OrbitCamera;
  private bladeLayer: BladeLayer;
  private craneLayer: CraneLayer;
  private basketLayer: BasketLayer;
  private pendingDrop: PointType | null = null;
  private downPos = { x: 0, y: 0 };
  private lastFocusNonce = 0;
  private lastStoreWrite = 0;

  constructor(canvas: HTMLCanvasElement) {
    super(canvas);

    this.camera = new pc.Entity('camera');
    this.camera.addComponent('camera', {
      clearColor: new pc.Color(0.07, 0.09, 0.13),
      nearClip: 0.1,
      farClip: 1000,
    });
    this.app.root.addChild(this.camera);
    this.orbit = new OrbitCamera(this.camera, canvas);

    this.bladeLayer = new BladeLayer(this.worldRoot, this.device);
    this.craneLayer = new CraneLayer(this.worldRoot, this.device);
    this.basketLayer = new BasketLayer(this.bladeLayer.rotorRoot, this.device);
    this.bladeLayer.loadBlade();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('dblclick', this.onDblClick);
    // 原生 HTML5 拖放：从侧栏吊点库拖到画布
    canvas.addEventListener('dragover', this.onDragOver);
    canvas.addEventListener('drop', this.onDrop);

    this.app.on('update', this.frame);
    this.app.start();
  }

  /** 侧栏吊点库开始拖放：下一次在画布上抬起指针即放置 */
  beginDrop(type: PointType): void {
    this.pendingDrop = type;
  }

  private onDragOver = (e: DragEvent): void => {
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    e.preventDefault();
  };

  private onDrop = (e: DragEvent): void => {
    e.preventDefault();
    const type = e.dataTransfer?.getData('application/x-lift-point') as PointType | '';
    if (!type) return;
    const rect = this.canvas.getBoundingClientRect();
    const r = this.screenToBusinessRay(e.clientX - rect.left, e.clientY - rect.top, this.camera);
    const ray: Ray = {
      origin: [r.origin.x, r.origin.y, r.origin.z],
      dir: [r.dir.x, r.dir.y, r.dir.z],
    };
    const pick = this.bladeLayer.pick(ray);
    if (pick) store.addPoint(type, pick);
    this.pendingDrop = null;
  };

  private businessRay(e: PointerEvent | MouseEvent): Ray {
    const rect = this.canvas.getBoundingClientRect();
    const r = this.screenToBusinessRay(e.clientX - rect.left, e.clientY - rect.top, this.camera);
    return { origin: [r.origin.x, r.origin.y, r.origin.z], dir: [r.dir.x, r.dir.y, r.dir.z] };
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.downPos = { x: e.clientX, y: e.clientY };
    if (e.button !== 0) return;
    const hitId = this.bladeLayer.pickPoint(this.businessRay(e));
    if (hitId) {
      store.selectPoint(hitId);
      this.bladeLayer.startDragPoint(hitId);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const ray = this.businessRay(e);
    if (this.bladeLayer.isDragging) {
      this.bladeLayer.dragPoint(ray);
      return;
    }
    if (e.buttons !== 0 || this.orbit.isInteracting) {
      this.bladeLayer.setHover(null);
      return;
    }
    const pick = this.bladeLayer.pick(ray);
    this.bladeLayer.setHover(pick);
    store.hoverPick = pick;
  };

  private onPointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    if (this.bladeLayer.isDragging) {
      this.bladeLayer.endDrag();
      return;
    }
    if (moved > 5) return;
    const ray = this.businessRay(e);
    if (this.pendingDrop) {
      const pick = this.bladeLayer.pick(ray);
      if (pick) store.addPoint(this.pendingDrop, pick);
      this.pendingDrop = null;
      return;
    }
    // 普通点击：选吊点，否则取消选择
    const hitId = this.bladeLayer.pickPoint(ray);
    store.selectPoint(hitId);
  };

  private onDblClick = (e: MouseEvent): void => {
    const pick = this.bladeLayer.pick(this.businessRay(e));
    if (pick) store.addPoint('main', pick);
  };

  reloadBlade(): void {
    this.bladeLayer.loadBlade();
  }

  /** 每帧更新：叶轮方位、吊点、吊机/吊篮几何、碰撞校核、视角跳转 */
  private frame = (dt: number): void => {
    const scheme = store.scheme;
    this.bladeLayer.setAzimuth(scheme.rotorLocked ? 0 : scheme.rotorAzimuth);
    this.bladeLayer.syncPoints();

    const m = this.bladeLayer.businessToLocalMatrix();
    const craneOut = this.craneLayer.update(scheme.crane, scheme.points, m);
    store.writeSlingAngles(craneOut.angles);

    const basketBox = this.basketLayer.update(scheme.basket);
    const equipment = [
      ...[...craneOut.boxes.entries()].map(([name, box]) => ({ name, box })),
      { name: '检修吊篮平台', box: basketBox },
    ];
    const result = checkCollisions(store.blade, this.bladeLayer.segmentBoxes, equipment);
    const gap = basketBladeGap(store.blade, scheme.basket);

    const contactIds = new Set(result.contacts.map((c) => c.segmentId));
    this.bladeLayer.setHighlights(contactIds);

    const now = performance.now();
    if (now - this.lastStoreWrite > 100) {
      this.lastStoreWrite = now;
      store.writeCollision(result, gap);
    }

    // 侧栏/分段列表请求的视角跳转
    const req = store.focusRequest;
    if (req && req.nonce !== this.lastFocusNonce) {
      this.lastFocusNonce = req.nonce;
      const local = this.bladeLayer.segmentWorldCenter(req.segmentId);
      if (local) {
        const world = this.worldRoot.getWorldTransform().transformPoint(local);
        this.orbit.focusOn(world);
      }
    }

    this.orbit.update(dt);
  };

  override destroy(): void {
    this.app.off('update', this.frame);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('dblclick', this.onDblClick);
    c.removeEventListener('dragover', this.onDragOver);
    c.removeEventListener('drop', this.onDrop);
    this.orbit.dispose();
    super.destroy();
  }
}
