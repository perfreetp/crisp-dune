/** 检修吊篮平台层：平台板、护栏、包围盒（挂在叶轮节点下，随叶片固定） */
import * as pc from 'playcanvas';
import type { AABB, BasketConfig } from '../lib/types';
import { basketLocalBox } from '../lib/collision';
import { addRenderMesh, createBoxMesh } from './meshFactory';

export class BasketLayer {
  readonly group: pc.Entity;
  private readonly device: pc.GraphicsDevice;
  private boxMesh: pc.Mesh;

  constructor(rotorRoot: pc.Entity, device: pc.GraphicsDevice) {
    this.device = device;
    this.group = new pc.Entity('basket');
    rotorRoot.addChild(this.group);
    this.boxMesh = createBoxMesh(device);

    const deckMat = new pc.StandardMaterial();
    deckMat.diffuse.set(0.2, 0.55, 0.85);
    deckMat.update();
    const railMat = new pc.StandardMaterial();
    railMat.diffuse.set(0.9, 0.75, 0.25);
    railMat.update();

    const deck = new pc.Entity('deck');
    addRenderMesh(deck, this.boxMesh, deckMat);
    this.group.addChild(deck);

    for (const name of ['post-fl', 'post-fr', 'post-rl', 'post-rr', 'rail-side1', 'rail-side2', 'rail-end1', 'rail-end2']) {
      const e = new pc.Entity(name);
      addRenderMesh(e, this.boxMesh, railMat);
      this.group.addChild(e);
    }
  }

  private entity(name: string): pc.Entity {
    const e = this.group.findByName(name);
    if (!e) throw new Error(`吊篮实体 ${name} 不存在`);
    return e as pc.Entity;
  }

  update(basket: BasketConfig): AABB {
    const box = basketLocalBox(basket);
    const cx = (box.min[0] + box.max[0]) / 2;
    const cy = (box.min[1] + box.max[1]) / 2;
    const cz = (box.min[2] + box.max[2]) / 2;
    const sx = box.max[0] - box.min[0];
    const sy = box.max[1] - box.min[1];
    const sz = box.max[2] - box.min[2];

    const deck = this.entity('deck');
    deck.setLocalPosition(cx, basket.height + 0.06, cz);
    deck.setLocalScale(sx, 0.12, sz);

    const post = (name: string, x: number, z: number) => {
      const e = this.entity(name);
      e.setLocalPosition(x, basket.height + basket.guardHeight / 2, z);
      e.setLocalScale(0.08, basket.guardHeight, 0.08);
    };
    post('post-fl', box.min[0], box.min[2]);
    post('post-fr', box.min[0], box.max[2]);
    post('post-rl', box.max[0], box.min[2]);
    post('post-rr', box.max[0], box.max[2]);

    const rail = (name: string, x: number, y: number, z: number, lx: number, lz: number) => {
      const e = this.entity(name);
      e.setLocalPosition(x, y, z);
      e.setLocalScale(lx, 0.07, lz);
    };
    const topY = basket.height + basket.guardHeight;
    rail('rail-side1', cx, topY, box.min[2], sx, 0.07);
    rail('rail-side2', cx, topY, box.max[2], sx, 0.07);
    rail('rail-end1', box.min[0], topY, cz, 0.07, sz);
    rail('rail-end2', box.max[0], topY, cz, 0.07, sz);

    return box;
  }
}
