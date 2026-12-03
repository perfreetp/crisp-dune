// 场景工厂：
//  - createCuratedScene()  打开工具时的"阿偶小院"成品场景（灰模构图 + 大量装饰 + 3 粒子层）
//  - createBugScenario()   第37格故障复盘态（左臂层级压在身体之下 + 叠上一格）
//  - createStressScene()   1200 装饰 + 8 粒子层压测场景
import {
  COLS, ROWS, FRAME_COUNT, BUG_FRAME, MAX_DECORATIONS, MAX_PARTICLE_LAYERS,
} from './types';
import type {
  ProjectState, LayerEntry, Decoration, MergeGroup, ParticleLayer, BackgroundLayer, CharacterLayer,
} from './types';
import { SPRITE_MAP, makeColorTileSprite } from './sprites';
import { CAMERA_SPEC } from './palette';
import { presetConfig } from './particles';

let seq = 0;
const uid = (p: string) => `${p}_${(seq++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

export const CHAR_ANCHOR = { x: 240, y: 238 }; // 灰模定的角色脚底中心

/** 阿偶五个部件的基础摆放（左上角设计坐标），顺序见 buildCharLayers */
export function buildCharLayers(buggy: boolean): { layers: CharacterLayer[]; frontOrder: string[] } {
  const a = CHAR_ANCHOR;
  const defs: Array<Omit<CharacterLayer, 'kind' | 'visible' | 'locked' | 'opacity'>> = [
    { id: 'char_xiaoou_head', name: '阿偶·头', spriteId: 'ch_xiaoou_head', anchorX: a.x, anchorY: a.y, offsetX: a.x - 6, offsetY: 213, exportName: 'char_xiaoou_head_v01' },
    { id: 'char_xiaoou_body', name: '阿偶·身体', spriteId: 'ch_xiaoou_body', anchorX: a.x, anchorY: a.y, offsetX: a.x - 6, offsetY: 223, exportName: 'char_xiaoou_body_v01' },
    { id: 'char_xiaoou_left_arm', name: '阿偶·左臂', spriteId: 'ch_xiaoou_left_arm', anchorX: a.x, anchorY: a.y, offsetX: a.x + 6, offsetY: 224, exportName: 'char_xiaoou_leftarm_v01' },
    { id: 'char_xiaoou_right_arm', name: '阿偶·右臂', spriteId: 'ch_xiaoou_right_arm', anchorX: a.x, anchorY: a.y, offsetX: a.x - 9, offsetY: 224, exportName: 'char_xiaoou_rightarm_v01' },
    { id: 'char_xiaoou_legs', name: '阿偶·腿靴', spriteId: 'ch_xiaoou_legs', anchorX: a.x, anchorY: a.y, offsetX: a.x - 4, offsetY: 231, exportName: 'char_xiaoou_legs_v01' },
  ];
  const layers: CharacterLayer[] = defs.map((d) => ({ ...d, kind: 'character', visible: true, locked: false, opacity: 1 }));
  // 面板自上而下 = 从前到后。正确顺序：头 → 左臂(画面右) → 右臂(画面左) → 身体 → 腿
  const fixed = ['char_xiaoou_head', 'char_xiaoou_left_arm', 'char_xiaoou_right_arm', 'char_xiaoou_body', 'char_xiaoou_legs'];
  // 故障顺序：身体压到左臂之上（左臂被身体盖住）——第37格跳变根因
  const buggyOrder = ['char_xiaoou_head', 'char_xiaoou_right_arm', 'char_xiaoou_body', 'char_xiaoou_left_arm', 'char_xiaoou_legs'];
  return { layers, frontOrder: buggy ? buggyOrder : fixed };
}

function bgLayer(id: string, name: string, bg: BackgroundLayer['bg'], exportName: string): BackgroundLayer {
  return { id, name, kind: 'background', bg, visible: true, locked: true, opacity: 1, exportName };
}

function decoFromBlock(blockId: string, x: number, y: number, nameSuffix?: string): Decoration {
  const sp = SPRITE_MAP[blockId];
  const id = uid('deco');
  return {
    id,
    blockId,
    name: `${sp.name}${nameSuffix ?? ''}`,
    family: sp.family,
    x: Math.round(x),
    y: Math.round(y),
    scale: 1,
  };
}

/** 确定性散点（前景小装饰铺量） */
function scatter(seed: number, count: number, xRange: [number, number], yRange: [number, number], blocks: string[]): Array<{ blockId: string; x: number; y: number }> {
  let a = seed >>> 0;
  const rnd = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Array<{ blockId: string; x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const blockId = blocks[Math.floor(rnd() * blocks.length)];
    const x = xRange[0] + rnd() * (xRange[1] - xRange[0]);
    const y = yRange[0] + rnd() * (yRange[1] - yRange[0]);
    out.push({ blockId, x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

interface BuildResult {
  state: ProjectState;
}

function baseState(projectName: string): ProjectState {
  return {
    projectName,
    order: [],
    layers: {},
    decorations: {},
    groups: {},
    currentFrame: 1,
    playing: false,
    overlayPrev: false,
    showGuide: true,
    activeColor: '#3f8f4f',
    selectedLayerId: null,
    selectedDecoId: null,
    camera: CAMERA_SPEC,
    bugScenario: false,
    lastAction: '场景已打开',
  };
}

/** 把装饰实例登记为"每个装饰一个图层行"，返回图层 id */
function registerDeco(state: ProjectState, d: Decoration, seqLabel: number): string {
  state.decorations[d.id] = d;
  const layerId = `lyr_${d.id}`;
  const entry: LayerEntry = {
    id: layerId,
    name: `${d.name} #${String(seqLabel).padStart(2, '0')}`,
    kind: 'deco',
    decorationId: d.id,
    visible: true,
    locked: false,
    opacity: 1,
  };
  state.layers[layerId] = entry;
  return layerId;
}

function makeParticle(preset: ParticleLayer['preset'], id: string, cx: number, cy: number, overrides?: Partial<ParticleLayer>): ParticleLayer {
  const cfg = presetConfig(preset);
  return {
    id,
    name: `${cfg.name}粒子层`,
    kind: 'particle',
    preset,
    density: cfg.density,
    spread: cfg.spread,
    speed: cfg.speed,
    colors: cfg.colors,
    shape: cfg.shape,
    cx, cy,
    visible: true,
    locked: false,
    opacity: 1,
    ...overrides,
  };
}

export function createCuratedScene(buggy = false): ProjectState {
  const state = baseState(buggy ? '阿偶小院 · 第37格故障复盘' : '阿偶的小院 · 暮色拼搭');
  state.currentFrame = buggy ? BUG_FRAME : 12;
  state.overlayPrev = buggy;
  state.bugScenario = buggy;
  state.showGuide = !buggy;

  // ---- 背景层（最底） ----
  const bgs: BackgroundLayer[] = [
    bgLayer('bg_sky', '背景·黄昏天空', 'sky', 'bg_village_sky_v01'),
    bgLayer('bg_mountains', '背景·远山', 'mountains', 'bg_village_mountains_v01'),
    bgLayer('bg_hills', '背景·草丘', 'hills', 'bg_village_hills_v01'),
    bgLayer('bg_ground', '背景·草地', 'ground', 'bg_village_ground_v01'),
    bgLayer('bg_path', '背景·泥路', 'path', 'bg_village_path_v01'),
  ];
  for (const b of bgs) state.layers[b.id] = b;

  // ---- 角色部件 ----
  const { layers: chars, frontOrder: charOrder } = buildCharLayers(buggy);
  for (const c of chars) state.layers[c.id] = c;

  // ---- 装饰布局（按灰模分区：远景/中景/近景） ----
  const placed: Array<{ blockId: string; x: number; y: number }> = [
    // 天空物
    { blockId: 'moon', x: 392, y: 16 },
    { blockId: 'cloud', x: 48, y: 20 },
    { blockId: 'cloud', x: 236, y: 12 },
    { blockId: 'cloud', x: 322, y: 42 },
    // 中景建筑与树
    { blockId: 'cottage', x: 44, y: 170 },
    { blockId: 'tree_oak', x: 18, y: 166 },
    { blockId: 'tree_oak', x: 424, y: 162 },
    { blockId: 'tree_pine', x: 140, y: 170 },
    { blockId: 'tree_pine', x: 330, y: 168 },
    { blockId: 'tree_pine', x: 384, y: 176 },
    // 栅栏（左段 / 右段）
    ...[96, 107, 118, 129].map((x) => ({ blockId: 'fence_seg', x, y: 202 })),
    ...[344, 355, 366, 377].map((x) => ({ blockId: 'fence_seg', x, y: 204 })),
    // 路标 / 灯柱 / 篝火
    { blockId: 'signpost', x: 292, y: 210 },
    { blockId: 'lantern_post', x: 202, y: 204 },
    { blockId: 'lantern_post', x: 276, y: 204 },
    { blockId: 'campfire', x: 168, y: 220 },
    { blockId: 'crate', x: 96, y: 212 },
    { blockId: 'barrel', x: 112, y: 211 },
    { blockId: 'crate', x: 70, y: 218 },
    // 水洼 + 睡莲（右侧）
    { blockId: 'water_pool', x: 322, y: 236 },
    { blockId: 'lily', x: 330, y: 234 },
    // 近景定点
    { blockId: 'rock', x: 52, y: 236 },
    { blockId: 'rock', x: 404, y: 238 },
    { blockId: 'rock', x: 300, y: 244 },
    { blockId: 'bush', x: 132, y: 238 },
    { blockId: 'bush', x: 356, y: 244 },
    { blockId: 'bush', x: 186, y: 250 },
    { blockId: 'reed', x: 312, y: 232 },
    { blockId: 'reed', x: 352, y: 236 },
    { blockId: 'crystal', x: 420, y: 250 },
    { blockId: 'mushroom', x: 150, y: 246 },
    { blockId: 'mushroom', x: 388, y: 252 },
    { blockId: 'flower_pink', x: 120, y: 252 },
    { blockId: 'flower_yellow', x: 140, y: 258 },
    { blockId: 'flower_pink', x: 300, y: 258 },
    { blockId: 'flower_yellow', x: 320, y: 262 },
    { blockId: 'grass_tuft', x: 80, y: 258 },
    { blockId: 'grass_tuft', x: 100, y: 262 },
    { blockId: 'grass_tuft', x: 200, y: 262 },
    { blockId: 'grass_tuft', x: 268, y: 260 },
    { blockId: 'grass_tuft', x: 440, y: 258 },
    { blockId: 'fern', x: 60, y: 252 },
    { blockId: 'fern', x: 430, y: 246 },
    { blockId: 'pebble', x: 220, y: 262 },
    { blockId: 'pebble', x: 260, y: 264 },
  ];
  // 前景散点铺量（避开角色脚下 225~255 / y>205 的核心区）
  const scatter1 = scatter(20240604, 26, [10, 470], [238, 266],
    ['grass_tuft', 'grass_tuft', 'flower_pink', 'flower_yellow', 'pebble', 'mushroom', 'fern']);
  for (const p of scatter1) {
    if (p.x > 222 && p.x < 258 && p.y > 232) continue;
    placed.push(p);
  }

  const decoLayerIds: string[] = [];
  const familyCounters: Record<string, number> = {};
  placed.forEach((p, i) => {
    const sp = SPRITE_MAP[p.blockId];
    familyCounters[sp.family] = (familyCounters[sp.family] ?? 0) + 1;
    const d = decoFromBlock(p.blockId, p.x, p.y, `·${String(i + 1).padStart(2, '0')}`);
    const lid = registerDeco(state, d, i + 1);
    decoLayerIds.push(lid);
  });

  // ---- 粒子层（3 层，策划氛围档） ----
  const fx: ParticleLayer[] = [
    makeParticle('firefly', 'fx_fireflies_1', CHAR_ANCHOR.x, 206, { density: 72, spread: 78 }),
    makeParticle('ember', 'fx_embers_camp', 173, 226, { density: 42, spread: 42 }),
    makeParticle('petal', 'fx_petals_1', 240, 130, { density: 38, spread: 210 }),
  ];
  for (const f of fx) state.layers[f.id] = f;

  // ---- 组装绘制顺序 ----
  // state.order 语义：数组下标 0 = 最前景（面板第一行 / ECharts z 最高 / 最后绘制）。
  // charOrder 本身已按「面板自上而下 = 前→后」给出（fixed/buggy 仅差左臂与身体的相对位）。
  const frontToBack: string[] = [
    'fx_fireflies_1', // 萤火最前
    'fx_embers_camp', // 篝火余烬
    ...charOrder, // 角色五部件（含第37格左臂/身体顺序）
    'fx_petals_1', // 花瓣在角色之后
    ...decoLayerIds.slice(24), // 近景装饰（花草/石/水/散点）
    ...decoLayerIds.slice(4, 24), // 中景装饰（屋/树/栅栏/灯/篝火道具）
    'bg_path',
    'bg_ground',
    'bg_hills',
    'bg_mountains',
    ...decoLayerIds.slice(0, 4), // 天空物（月/云）
    'bg_sky', // 天空最底
  ];
  // 保险：确保所有层都在 order 中
  const known = new Set(frontToBack);
  for (const id of Object.keys(state.layers)) if (!known.has(id)) frontToBack.push(id);
  state.order = frontToBack;

  state.lastAction = buggy ? '已载入第37格故障复盘：左臂层级错误，已叠上第36格' : '示例场景就绪：拖拽左侧像素块到画布开始拼搭';
  return state;
}

/** 性能压测场景：1200 装饰 + 8 粒子层 */
export function createStressScene(particleDensity = 120): ProjectState {
  const state = baseState(`性能压测 · ${MAX_DECORATIONS}装饰 / ${MAX_PARTICLE_LAYERS}粒子层`);
  state.showGuide = false;
  state.currentFrame = BUG_FRAME;

  for (const b of [
    bgLayer('bg_sky', '背景·黄昏天空', 'sky', 'bg_village_sky_v01'),
    bgLayer('bg_mountains', '背景·远山', 'mountains', 'bg_village_mountains_v01'),
    bgLayer('bg_ground', '背景·草地', 'ground', 'bg_village_ground_v01'),
  ]) state.layers[b.id] = b;

  // 1200 个装饰：网格抖动铺在整个地面/中景区
  const pool = ['grass_tuft', 'grass_tuft', 'flower_pink', 'flower_yellow', 'pebble', 'bush', 'rock', 'mushroom', 'fern', 'reed', 'crate', 'fence_seg', 'crystal'];
  const cols = 40;
  const rows = 30;
  let n = 0;
  for (let gy = 0; gy < rows && n < MAX_DECORATIONS; gy++) {
    for (let gx = 0; gx < cols && n < MAX_DECORATIONS; gx++) {
      const blockId = pool[(gx * 7 + gy * 13 + (gx + gy) % 3) % pool.length];
      const sp = SPRITE_MAP[blockId];
      const w = Math.max(...sp.map.map((r) => r.length));
      const h = sp.map.length;
      const x = 4 + gx * (472 / cols) + ((n * 37) % 9) - 4;
      const y = 168 + gy * (100 / rows) + ((n * 53) % 7) - 3;
      const d = decoFromBlock(blockId, Math.max(0, Math.min(COLS - w, x)), Math.max(0, Math.min(ROWS - h, y)));
      const lid = registerDeco(state, d, n + 1);
      state.layers[lid] = state.layers[lid];
      n++;
    }
  }

  // 8 个粒子层（每种预设一层）
  const presets: ParticleLayer['preset'][] = ['firefly', 'ember', 'snow', 'dust', 'leaf', 'petal', 'rain', 'sparkle'];
  presets.forEach((p, i) => {
    const fx = makeParticle(p, `fx_stress_${p}`, 240, 150 + (i % 3) * 30, {
      density: Math.min(particleDensity, 260),
      spread: 150 + (i % 4) * 25,
    });
    state.layers[fx.id] = fx;
  });

  // 顺序：背景 → 1200 装饰（按登记顺序）→ 8 粒子层
  const decoIds = Object.values(state.layers).filter((l) => l.kind === 'deco').map((l) => l.id);
  const fxIds = presets.map((p) => `fx_stress_${p}`);
  const backToFront = ['bg_sky', 'bg_mountains', 'bg_ground', ...decoIds, ...fxIds];
  state.order = [...backToFront].reverse();
  state.lastAction = `压测场景：${n} 个装饰、8 个粒子层（每层 ${particleDensity} 粒子）`;
  return state;
}

/** 颜色审计：统计一个装饰实例像素中各色值数量（合并前后比对，证明颜色不串） */
export function auditDecorationColors(d: Decoration): Record<string, number> {
  const sp = d.blockId.startsWith('tile_') && d.tint ? makeColorTileSprite(d.tint) : SPRITE_MAP[d.blockId];
  const counts: Record<string, number> = {};
  if (!sp) return counts;
  for (const row of sp.map) {
    for (const ch of row) {
      if (ch === '.' || ch === ' ') continue;
      const hex = sp.colors[ch];
      if (!hex) continue;
      counts[hex] = (counts[hex] ?? 0) + 1;
    }
  }
  return counts;
}

export { uid, FRAME_COUNT };
export type { MergeGroup };
