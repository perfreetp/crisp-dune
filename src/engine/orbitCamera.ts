/** 轻量轨道相机：左键旋转、右键平移、滚轮缩放、聚焦目标 */
import * as pc from 'playcanvas';

export class OrbitCamera {
  private camera: pc.Entity;
  private el: HTMLElement;
  target = new pc.Vec3(30, 0, 0);
  yaw = 1.15;
  pitch = 0.32;
  distance = 78;
  private minDist = 8;
  private maxDist = 220;
  private dragging = false;
  private panning = false;
  private lastX = 0;
  private lastY = 0;
  /** 聚焦动画 */
  private focus: { fromTarget: pc.Vec3; toTarget: pc.Vec3; t: number } | null = null;

  constructor(camera: pc.Entity, el: HTMLElement) {
    this.camera = camera;
    this.el = el;
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.apply();
  }

  dispose(): void {
    this.el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.el.removeEventListener('wheel', this.onWheel);
  }

  /** 相机是否正在占用指针（用于区分场景拾取拖拽） */
  get isInteracting(): boolean {
    return this.dragging || this.panning;
  }

  private onDown = (e: PointerEvent): void => {
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (e.button === 2 || e.shiftKey) this.panning = true;
    else this.dragging = true;
    this.focus = null;
  };

  private onUp = (): void => {
    this.dragging = false;
    this.panning = false;
  };

  private onMove = (e: PointerEvent): void => {
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (this.dragging) {
      this.yaw -= dx * 0.006;
      this.pitch = pc.math.clamp(this.pitch + dy * 0.006, -1.35, 1.35);
      this.apply();
    } else if (this.panning) {
      const scale = this.distance * 0.0016;
      // 由相机朝向推导右/上方向，按指针位移平移观察目标
      const pos = this.camera.getPosition();
      const fwd = new pc.Vec3().sub2(this.target, pos).normalize();
      const right = new pc.Vec3().cross(fwd, pc.Vec3.UP).normalize();
      const up = new pc.Vec3().cross(right, fwd).normalize();
      this.target.addScaled(right, -dx * scale);
      this.target.addScaled(up, dy * scale);
      this.apply();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.distance = pc.math.clamp(
      this.distance * (1 + Math.sign(e.deltaY) * 0.08),
      this.minDist,
      this.maxDist,
    );
    this.apply();
  };

  focusOn(point: pc.Vec3): void {
    this.focus = {
      fromTarget: this.target.clone(),
      toTarget: point.clone(),
      t: 0,
    };
    this.distance = Math.min(this.distance, 40);
  }

  update(dt: number): void {
    if (this.focus) {
      this.focus.t = Math.min(1, this.focus.t + dt * 2.2);
      const k = 1 - Math.pow(1 - this.focus.t, 3);
      this.target.lerp(this.focus.fromTarget, this.focus.toTarget, k);
      if (this.focus.t >= 1) this.focus = null;
      this.apply();
    }
  }

  apply(): void {
    const cp = Math.cos(this.pitch);
    const pos = new pc.Vec3(
      this.target.x + this.distance * cp * Math.cos(this.yaw),
      this.target.y + this.distance * Math.sin(this.pitch),
      this.target.z + this.distance * cp * Math.sin(this.yaw),
    );
    this.camera.setPosition(pos);
    this.camera.lookAt(this.target);
  }
}
