// three.js 场景控制器:与 Solid 解耦,通过 sync(project,result) 做幂等 diff 同步。
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CATEGORY_COLOR } from '@/domain/constants';
import type {
  DerivedStall,
  ProjectState,
  ReflowResult,
  SeamConnector,
} from '@/domain/types';
import { createMaterials, disposeMaterials, type MaterialSet } from './materials';
import { makeTextSprite } from './labels';

interface StallView {
  group: THREE.Group;
  frame: THREE.Mesh;
  edges: THREE.LineSegments;
  backboard?: THREE.Mesh;
  counter: THREE.Mesh;
  legs: THREE.Mesh[];
  label: THREE.Sprite;
  conflictBox?: THREE.BoxHelper;
  highlight?: THREE.LineSegments;
}

export class SceneController {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly materials: MaterialSet;
  private readonly resizeObserver: ResizeObserver;

  private readonly venueGroup = new THREE.Group();
  private readonly aisleMesh = new THREE.Mesh();
  private readonly rowsGroup = new THREE.Group();
  private readonly seamGroup = new THREE.Group();
  private readonly stallViews = new Map<string, StallView>();
  private readonly seamViews = new Map<string, THREE.Mesh>();

  private pickables: THREE.Object3D[] = [];
  private selectedId: string | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private rafId = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly onPick: (stallId: string) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0xf4f6f8);
    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      500,
    );
    this.camera.position.set(14, 18, 20);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2.1;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 80;
    this.controls.target.set(10, 0, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xb0bec5, 0.9);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(12, 22, 10);
    dir.castShadow = true;
    this.scene.add(hemi, dir);

    this.materials = createMaterials();
    this.scene.add(this.venueGroup, this.aisleMesh, this.rowsGroup, this.seamGroup);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.animate();
  }

  private readonly animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  // ---------- 场地(仅随 project.venue 变化重建) ----------
  private buildVenue(project: ProjectState): void {
    this.venueGroup.clear();
    const { bounds, grid, aisle } = project.venue;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(bounds.width, bounds.depth),
      this.materials.ground,
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(bounds.minX + bounds.width / 2, 0, bounds.minZ + bounds.depth / 2);
    ground.receiveShadow = true;
    this.venueGroup.add(ground);

    // 柱网线:沿 i、j 方向连线
    const linePts: THREE.Vector3[] = [];
    for (let j = 0; j < grid.countZ; j++) {
      for (let i = 0; i < grid.countX; i++) {
        const x = grid.origin.x + i * grid.spacingX;
        const z = grid.origin.z + j * grid.spacingZ;
        if (i < grid.countX - 1) linePts.push(new THREE.Vector3(x, 0.02, z), new THREE.Vector3(x + grid.spacingX, 0.02, z));
        if (j < grid.countZ - 1) linePts.push(new THREE.Vector3(x, 0.02, z), new THREE.Vector3(x, 0.02, z + grid.spacingZ));
      }
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    this.venueGroup.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xb0bec5 })));

    // 立柱体 + 编号
    for (const col of grid.columns) {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 3.2, 16),
        this.materials.column,
      );
      cyl.position.set(col.position.x, 1.6, col.position.z);
      cyl.castShadow = true;
      this.venueGroup.add(cyl);
      const label = makeTextSprite(col.id, { scale: 0.7 });
      label.position.set(col.position.x, 3.4, col.position.z);
      this.venueGroup.add(label);
    }

    // 通道平面
    const aisleWidth = aisle.nominalWidth;
    this.aisleMesh.geometry.dispose();
    this.aisleMesh.geometry = new THREE.PlaneGeometry(
      aisle.endX - aisle.startX,
      aisleWidth,
    );
    this.aisleMesh.rotation.x = -Math.PI / 2;
    this.aisleMesh.position.set((aisle.startX + aisle.endX) / 2, 0.03, aisle.centerZ);
  }

  // ---------- 主同步入口 ----------
  sync(project: ProjectState, result: ReflowResult): void {
    if (this.venueGroup.children.length === 0) this.buildVenue(project);

    this.updateAisle(result);
    this.syncStalls(project, result);
    this.syncSeams(result);
    this.applySelection();
  }

  private updateAisle(result: ReflowResult): void {
    const ok = result.aisle.after >= result.aisle.required - 1e-9;
    this.aisleMesh.material = ok ? this.materials.aisleOk : this.materials.aisleBad;
  }

  private syncStalls(project: ProjectState, result: ReflowResult): void {
    const liveIds = new Set<string>();
    const errorStallIds = new Set(
      result.conflicts
        .filter((c) => c.severity === 'ERROR')
        .flatMap((c) => c.stallIds),
    );

    for (const rowId of project.rowOrder) {
      for (const stallId of project.rows[rowId].stallIds) {
        liveIds.add(stallId);
        const stall = project.stalls[stallId];
        const derived = result.derivedStalls[stallId];
        const existing = this.stallViews.get(stallId);
        if (existing) {
          this.rowsGroup.remove(existing.group);
          this.disposeStallView(existing);
        }
        const view = this.buildStallView(stall.category, derived, errorStallIds.has(stallId));
        view.group.userData.stallId = stallId;
        view.group.userData.category = stall.category;
        this.stallViews.set(stallId, view);
        this.rowsGroup.add(view.group);
      }
    }

    // 删除已不存在的摊位
    for (const [id, view] of this.stallViews) {
      if (!liveIds.has(id)) {
        this.rowsGroup.remove(view.group);
        this.disposeStallView(view);
        this.stallViews.delete(id);
      }
    }
    this.pickables = [...this.stallViews.values()].map((v) => v.group);
  }

  private buildStallView(
    category: ProjectState['stalls'][string]['category'],
    derived: DerivedStall,
    hasError: boolean,
  ): StallView {
    const group = new THREE.Group();
    const p = derived.placement;
    const width = p.x1 - p.x0;
    const depth = Math.abs(p.zBack - p.zFront);
    const height = derived.source.dims.height;
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.zFront + p.zBack) / 2;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      this.materials.frame[category],
    );
    frame.position.set(cx, height / 2, cz);
    frame.castShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(frame.geometry),
      new THREE.LineBasicMaterial({ color: CATEGORY_COLOR[category] }),
    );
    edges.position.copy(frame.position);
    group.add(frame, edges);

    // 背板
    let backboard: THREE.Mesh | undefined;
    if (derived.backboard) {
      const bb = derived.backboard;
      backboard = new THREE.Mesh(
        new THREE.BoxGeometry(bb.width, bb.height, bb.thickness),
        this.materials.backboard,
      );
      backboard.position.copy(bb.position);
      backboard.castShadow = true;
      group.add(backboard);
    }

    // 陈列台
    const f = derived.displayCounter.footprint;
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(
        f.maxX - f.minX,
        derived.displayCounter.height,
        f.maxZ - f.minZ,
      ),
      this.materials.counter,
    );
    counter.position.set(
      (f.minX + f.maxX) / 2,
      derived.displayCounter.height / 2,
      (f.minZ + f.maxZ) / 2,
    );
    group.add(counter);

    // 立柱
    const legs: THREE.Mesh[] = [];
    for (const leg of derived.legs) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, height, 10),
        leg.withinSnapTolerance ? this.materials.leg : this.materials.legWarn,
      );
      mesh.position.set(leg.position.x, height / 2, leg.position.z);
      legs.push(mesh);
      group.add(mesh);
    }

    const label = makeTextSprite(derived.source.stallNo, {
      color: hasError ? '#b71c1c' : '#0d47a1',
      scale: 0.85,
    });
    label.position.set(cx, height + 0.5, cz);
    group.add(label);

    const view: StallView = { group, frame, edges, backboard, counter, legs, label };
    if (hasError) {
      view.conflictBox = new THREE.BoxHelper(frame, 0xd32f2f);
      group.add(view.conflictBox);
    }
    return view;
  }

  private syncSeams(result: ReflowResult): void {
    this.seamGroup.clear();
    this.seamViews.clear();
    for (const seam of result.seams) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.4, 0.12),
        seam.status === 'OK' ? this.materials.connectorOk : this.materials.connectorBad,
      );
      mesh.position.set(seam.x, 1.6, this.seamZ(result, seam));
      mesh.userData.seamId = seam.id;
      this.seamGroup.add(mesh);
      this.seamViews.set(seam.id, mesh);
    }
  }

  private seamZ(result: ReflowResult, seam: SeamConnector): number {
    const layout = result.rowLayouts[seam.rowId];
    const item = layout.items.find((i) => i.stallId === seam.rightStallId);
    return item ? (item.placement.zFront + item.placement.zBack) / 2 : 0;
  }

  private applySelection(): void {
    for (const [id, view] of this.stallViews) {
      const selected = id === this.selectedId;
      if (selected && !view.highlight) {
        const highlight = new THREE.LineSegments(
          new THREE.EdgesGeometry(view.frame.geometry),
          new THREE.LineBasicMaterial({ color: 0xffd600 }),
        );
        highlight.position.copy(view.frame.position);
        highlight.scale.setScalar(1.04);
        view.group.add(highlight);
        view.highlight = highlight;
      } else if (!selected && view.highlight) {
        view.group.remove(view.highlight);
        view.highlight.geometry.dispose();
        (view.highlight.material as THREE.Material).dispose();
        view.highlight = undefined;
      }
    }
  }

  setSelection(sel: { kind: string; id: string | null }): void {
    this.selectedId = sel.kind === 'stall' ? sel.id : null;
    this.applySelection();
  }

  // ---------- 射线点选(区分点击与 OrbitControls 拖拽) ----------
  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDown = { x: e.clientX, y: e.clientY };
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.pointerDown.x;
    const dy = e.clientY - this.pointerDown.y;
    this.pointerDown = null;
    if (Math.hypot(dx, dy) > 5) return; // 拖拽,不算点击
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData.stallId) obj = obj.parent;
      if (obj?.userData.stallId) this.onPick(obj.userData.stallId as string);
    }
  };

  capturePNG(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private disposeStallView(view: StallView): void {
    view.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const sprite = o as THREE.Sprite;
      const mat = (sprite.material as THREE.Material | undefined) ?? (mesh.material as THREE.Material | undefined);
      if (mat && (mat as THREE.SpriteMaterial).map) (mat as THREE.SpriteMaterial).map?.dispose();
    });
    view.conflictBox?.geometry?.dispose();
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    disposeMaterials(this.materials);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
