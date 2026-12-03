// Canvas 文字精灵:柱编号与摊位编号,无需外部字体/贴图资源。
import * as THREE from 'three';

export function makeTextSprite(
  text: string,
  options: { color?: string; bg?: string; scale?: number } = {},
): THREE.Sprite {
  const { color = '#1a1a1a', bg = 'rgba(255,255,255,0.75)', scale = 1 } = options;
  const fontSize = 48;
  const pad = 12;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = `bold ${fontSize}px sans-serif`;
  const metrics = ctx.measureText(text);
  canvas.width = Math.ceil(metrics.width + pad * 2);
  canvas.height = fontSize + pad * 2;
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pad, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(0.55 * scale * aspect, 0.55 * scale, 1);
  sprite.renderOrder = 999;
  return sprite;
}
