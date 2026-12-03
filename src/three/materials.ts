// three 层共享材质:按摊位类别与状态复用,避免每摊新建材质。
import * as THREE from 'three';
import { CATEGORY_COLOR } from '@/domain/constants';
import type { StallCategory } from '@/domain/types';

export interface MaterialSet {
  frame: Record<StallCategory, THREE.MeshStandardMaterial>;
  backboard: THREE.MeshStandardMaterial;
  counter: THREE.MeshStandardMaterial;
  leg: THREE.MeshStandardMaterial;
  legWarn: THREE.MeshStandardMaterial;
  connectorOk: THREE.MeshStandardMaterial;
  connectorBad: THREE.MeshStandardMaterial;
  column: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  aisleOk: THREE.MeshBasicMaterial;
  aisleBad: THREE.MeshBasicMaterial;
  selection: THREE.MeshBasicMaterial;
}

export function createMaterials(): MaterialSet {
  const frame = {
    FRESH: new THREE.MeshStandardMaterial({
      color: CATEGORY_COLOR.FRESH,
      transparent: true,
      opacity: 0.35,
    }),
    COOKED: new THREE.MeshStandardMaterial({
      color: CATEGORY_COLOR.COOKED,
      transparent: true,
      opacity: 0.35,
    }),
    GROCERY: new THREE.MeshStandardMaterial({
      color: CATEGORY_COLOR.GROCERY,
      transparent: true,
      opacity: 0.35,
    }),
  };
  return {
    frame,
    backboard: new THREE.MeshStandardMaterial({ color: 0x6d4c41, transparent: true, opacity: 0.85 }),
    counter: new THREE.MeshStandardMaterial({ color: 0xffb300, transparent: true, opacity: 0.9 }),
    leg: new THREE.MeshStandardMaterial({ color: 0x37474f }),
    legWarn: new THREE.MeshStandardMaterial({ color: 0xd32f2f }),
    connectorOk: new THREE.MeshStandardMaterial({ color: 0x2e7d32 }),
    connectorBad: new THREE.MeshStandardMaterial({ color: 0xd32f2f, emissive: 0x550000 }),
    column: new THREE.MeshStandardMaterial({ color: 0x90a4ae }),
    ground: new THREE.MeshStandardMaterial({ color: 0xeceff1 }),
    aisleOk: new THREE.MeshBasicMaterial({ color: 0x90caf9, transparent: true, opacity: 0.25 }),
    aisleBad: new THREE.MeshBasicMaterial({ color: 0xef5350, transparent: true, opacity: 0.35 }),
    selection: new THREE.MeshBasicMaterial({ color: 0xffd600, wireframe: true }),
  };
}

export function disposeMaterials(m: MaterialSet): void {
  Object.values(m.frame).forEach((x) => x.dispose());
  Object.values(m).forEach((x) => {
    if (x && 'dispose' in x && x !== m.frame) (x as THREE.Material).dispose();
  });
}
