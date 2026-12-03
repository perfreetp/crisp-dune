// 粒子运行时：确定性种子 + 按 preset 的运动模型。
// 渲染由 ECharts custom series 每帧读取本系统的粒子数组落屏。
import { COLS, ROWS, MAX_PARTICLES_PER_LAYER } from './types';
import type { ParticleLayer } from './types';

export interface RuntimeParticle {
  x: number;
  y: number;
  size: number; // 格
  color: string;
  alpha: number;
  vx: number;
  vy: number;
  phase: number;
  seed: number;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ParticleSystem {
  private runtime = new Map<string, RuntimeParticle[]>();
  private t = 0;

  /** 按图层配置（重新）生成粒子 */
  sync(layer: ParticleLayer) {
    const count = Math.max(0, Math.min(MAX_PARTICLES_PER_LAYER, layer.density | 0));
    const r = mulberry32(hashStr(layer.id) ^ 0x9e3779b9);
    const arr: RuntimeParticle[] = [];
    const palette = layer.colors.length ? layer.colors : ['#ffd166', '#fff3c4'];
    for (let i = 0; i < count; i++) {
      const ang = r() * Math.PI * 2;
      const rad = Math.sqrt(r()) * layer.spread;
      arr.push({
        x: layer.cx + Math.cos(ang) * rad,
        y: layer.cy + Math.sin(ang) * rad * 0.7,
        size: 0.6 + r() * (layer.shape === 'spark' ? 1.6 : 1.2),
        color: palette[Math.floor(r() * palette.length)],
        alpha: 0.55 + r() * 0.45,
        vx: (r() - 0.5) * 6,
        vy: 0,
        phase: r() * Math.PI * 2,
        seed: r(),
      });
    }
    this.runtime.set(layer.id, arr);
  }

  syncAll(layers: ParticleLayer[]) {
    const live = new Set(layers.map((l) => l.id));
    for (const l of layers) this.sync(l);
    for (const id of [...this.runtime.keys()]) if (!live.has(id)) this.runtime.delete(id);
  }

  get(layerId: string): RuntimeParticle[] {
    return this.runtime.get(layerId) ?? [];
  }

  delete(layerId: string) {
    this.runtime.delete(layerId);
  }

  totalParticles(layers: ParticleLayer[]): number {
    return layers.reduce((n, l) => n + (l.visible ? this.get(l.id).length : 0), 0);
  }

  update(dt: number, layers: ParticleLayer[]) {
    this.t += dt;
    const t = this.t;
    for (const layer of layers) {
      const arr = this.runtime.get(layer.id);
      if (!arr) continue;
      const sp = layer.speed;
      const spread = layer.spread;
      for (const p of arr) {
        switch (layer.preset) {
          case 'firefly': {
            p.phase += dt * (1.2 + p.seed);
            p.x += (Math.sin(p.phase * 1.7 + p.seed * 9) * 7 + p.vx) * dt * sp;
            p.y += (Math.cos(p.phase * 1.3 + p.seed * 5) * 5) * dt * sp;
            p.alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3 + p.phase * 3));
            break;
          }
          case 'ember': {
            p.y -= (7 + p.seed * 10) * dt * sp;
            p.x += Math.sin(t * 2 + p.phase) * 6 * dt * sp;
            p.alpha = Math.max(0.15, p.alpha - dt * 0.25);
            if (p.y < layer.cy - spread) {
              p.y = layer.cy + spread * 0.6;
              p.x = layer.cx + (p.seed - 0.5) * spread * 1.6;
              p.alpha = 0.9;
            }
            break;
          }
          case 'snow': {
            p.y += (5 + p.seed * 7) * dt * sp;
            p.x += Math.sin(t * 1.2 + p.phase) * 5 * dt * sp;
            if (p.y > ROWS + 2) { p.y = -2; p.x = layer.cx + (p.seed - 0.5) * COLS * 0.9; }
            break;
          }
          case 'dust': {
            p.x += (3 + p.seed * 5) * dt * sp;
            p.y += Math.sin(t + p.phase) * 2 * dt;
            if (p.x > COLS + 2) p.x = -2;
            break;
          }
          case 'leaf':
          case 'petal': {
            p.y += (6 + p.seed * 8) * dt * sp;
            p.x += Math.sin(t * 2.2 + p.phase) * 10 * dt * sp;
            if (p.y > ROWS + 2) { p.y = -2; p.x = layer.cx + (p.seed - 0.5) * spread * 2; }
            break;
          }
          case 'rain': {
            p.y += (46 + p.seed * 30) * dt * sp;
            p.x += 6 * dt * sp;
            if (p.y > ROWS + 4) { p.y = -4; p.x = p.seed * COLS; }
            break;
          }
          case 'sparkle': {
            p.phase += dt * 4;
            p.alpha = 0.2 + 0.8 * Math.abs(Math.sin(p.phase));
            p.x += p.vx * dt * 0.3 * sp;
            p.y += p.vy * dt * 0.3 * sp;
            break;
          }
        }
        // 扩散范围软约束：飘出中心扩散圈太远则拉回
        const dx = p.x - layer.cx;
        const dy = (p.y - layer.cy) / 0.7;
        const dist = Math.hypot(dx, dy);
        const maxR = spread * 1.25 + 8;
        if (dist > maxR) {
          const k = maxR / dist;
          p.x = layer.cx + dx * k * 0.98;
          p.y = layer.cy + (p.y - layer.cy) * k * 0.98;
        }
        p.x = Math.max(-4, Math.min(COLS + 4, p.x));
        p.y = Math.max(-4, Math.min(ROWS + 4, p.y));
      }
    }
  }
}

/** 粒子预设的默认配置（色板内颜色） */
export function presetConfig(preset: ParticleLayer['preset']): Pick<ParticleLayer, 'density' | 'spread' | 'speed' | 'colors' | 'shape' | 'name'> {
  switch (preset) {
    case 'firefly': return { name: '萤火', density: 70, spread: 70, speed: 1, colors: ['#a7e08a', '#ffd166', '#fff3c4'], shape: 'spark' };
    case 'ember': return { name: '余烬', density: 60, spread: 46, speed: 1, colors: ['#e08a1e', '#f2b134', '#ffd166'], shape: 'square' };
    case 'snow': return { name: '落雪', density: 120, spread: 220, speed: 1, colors: ['#f4f0e6', '#a8e4f0'], shape: 'square' };
    case 'dust': return { name: '尘光', density: 80, spread: 160, speed: 0.7, colors: ['#d9b98a', '#f4f0e6'], shape: 'square' };
    case 'leaf': return { name: '落叶', density: 40, spread: 180, speed: 1, colors: ['#8a5f3c', '#a97c50', '#57b35e'], shape: 'square' };
    case 'petal': return { name: '花瓣', density: 46, spread: 150, speed: 0.9, colors: ['#e879a8', '#f4b8d4', '#7fd8c4'], shape: 'square' };
    case 'rain': return { name: '夜雨', density: 160, spread: 240, speed: 1.4, colors: ['#4fa8d8', '#a8e4f0'], shape: 'square' };
    case 'sparkle': return { name: '星屑', density: 90, spread: 120, speed: 0.6, colors: ['#fff3c4', '#b9a8e8', '#7fd8c4'], shape: 'spark' };
  }
}

export const PARTICLE_PRESETS: ParticleLayer['preset'][] = [
  'firefly', 'ember', 'snow', 'dust', 'leaf', 'petal', 'rain', 'sparkle',
];
