/** PlayCanvas 场景基座：应用、灯光、坐标框架、通用工具 */
import * as pc from 'playcanvas';
import { addRenderMesh } from './meshFactory';

/**
 * 业务坐标（叶片局部约定 x=展向 y=挥舞 z=竖直向上）→ 引擎 y-up。
 * worldRoot 绕 x 轴旋转 +90°：业务 (x,y,z) 映射到引擎 (x,-z,y)。
 */
export const ROOT_ROTATION_X = 90;

export abstract class SceneBase {
  readonly app: pc.Application;
  /** 坐标换算根节点，所有业务对象都挂在它下面 */
  readonly worldRoot: pc.Entity;
  protected device: pc.GraphicsDevice;
  protected readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.app = new pc.Application(canvas, {
      mouse: new pc.Mouse(canvas),
      touch: new pc.TouchDevice(canvas),
    } as ConstructorParameters<typeof pc.Application>[1]);
    this.device = this.app.graphicsDevice;
    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', this.onResize);

    this.worldRoot = new pc.Entity('worldRoot');
    this.worldRoot.setLocalEulerAngles(ROOT_ROTATION_X, 0, 0);
    this.app.root.addChild(this.worldRoot);

    this.setupLights();
    this.setupGround();
  }

  private onResize = (): void => {
    this.app.resizeCanvas();
  };

  private setupLights(): void {
    const amb = new pc.Entity('ambient');
    amb.addComponent('light', {
      type: pc.LIGHTTYPE_DIRECTIONAL,
      color: new pc.Color(0.55, 0.58, 0.65),
    });
    this.app.root.addChild(amb);

    const key = new pc.Entity('keyLight');
    key.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.95, 0.93, 0.88),
      intensity: 1.15,
    });
    key.setLocalEulerAngles(35, 40, -25);
    this.app.root.addChild(key);

    const fill = new pc.Entity('fillLight');
    fill.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.5, 0.62, 0.85),
      intensity: 0.45,
    });
    fill.setLocalEulerAngles(-40, -120, 20);
    this.app.root.addChild(fill);
  }

  private setupGround(): void {
    // 地平面放在业务坐标 z=0（经 worldRoot 变换后水平）
    const ground = new pc.Entity('ground');
    ground.addComponent('render', {
      type: 'plane',
      material: this.makeMat([0.16, 0.18, 0.2], { opacity: 0.9 }),
    });
    ground.setLocalScale(160, 1, 160);
    ground.setLocalPosition(30, 0, 0);
    this.worldRoot.addChild(ground);

    // 网格线（业务 x-y 平面，即地面）
    const lines: Array<[number, number, number, number, number, number]> = [];
    const size = 80;
    const step = 5;
    for (let g = -size; g <= size; g += step) {
      lines.push([-10, g, 0.02, 70, g, 0.02]);
      lines.push([g, -size, 0.02, g, size, 0.02]);
    }
    const mesh = new pc.Mesh(this.device);
    mesh.setPositions(lines.flat());
    mesh.update(pc.PRIMITIVE_LINES);
    const mat = new pc.BasicMaterial();
    mat.color.set(0.35, 0.42, 0.5);
    mat.update();
    const grid = new pc.Entity('grid');
    addRenderMesh(grid, mesh, mat);
    this.worldRoot.addChild(grid);
  }

  makeMat(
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

  /**
   * 屏幕像素坐标 → 业务世界射线（worldRoot 子树空间）。
   * 注意：PlayCanvas 组件的 screenToWorld(x,y,z) 接收像素坐标，内部自行归一化，
   * 这里不能预先转 NDC。
   */
  screenToBusinessRay(screenX: number, screenY: number, camera: pc.Entity): { origin: pc.Vec3; dir: pc.Vec3 } {
    const near = new pc.Vec3();
    const far = new pc.Vec3();
    camera.camera!.screenToWorld(screenX, screenY, camera.camera!.nearClip, near);
    camera.camera!.screenToWorld(screenX, screenY, camera.camera!.farClip, far);
    const inv = this.worldRoot.getWorldTransform().clone().invert();
    const o = inv.transformPoint(near);
    const f = inv.transformPoint(far);
    const d = f.sub(o).normalize();
    return { origin: o, dir: d };
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
    this.app.destroy();
  }
}
