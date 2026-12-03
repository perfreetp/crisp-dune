// 像素块库 + 阿偶角色部件
// map 字符 -> colors 中的 hex；'.'/' ' 透明。行宽允许不一致（解析时按最大宽补透明）。
import type { PixelSprite } from './types';

const OUT = '#17182b'; // 统一轮廓黑蓝

function sp(
  id: string,
  name: string,
  category: PixelSprite['category'],
  family: PixelSprite['family'],
  map: string[],
  colors: Record<string, string>,
  extra?: Partial<PixelSprite>,
): PixelSprite {
  return { id, name, category, family, map, colors: { k: OUT, ...colors }, ...extra };
}

export const SPRITES: PixelSprite[] = [
  // ============ 角色：阿偶（5 个独立图层部件，可分别排序） ============
  sp('ch_xiaoou_head', '阿偶·头', 'character', 'skin', [
    '...kkkkkk...',
    '..khhhhhhk..',
    '.khhhhhhhhk.',
    '.khhhhhhhhk.',
    '.khsssssshk.',
    '.khsksskshk.',
    '.khsssksssk.',
    '.khsdssssdk.',
    '..kssssssk..',
    '...kddddk...',
    '....kkkk....',
  ], { h: '#2d2f45', s: '#f2c9a0', d: '#d99e6e' }, {
    pivot: { x: 6, y: 11 }, tags: ['角色', '头', '第37格'],
  }),
  sp('ch_xiaoou_body', '阿偶·身体(红衣)', 'character', 'skin', [
    '...kkkkkk...',
    '..krrrrrrk..',
    '.krrrrrrrrk.',
    '.krryyyrrrk.',
    '.krrrrrrrrk.',
    '.krRrrrrRrk.',
    '.krrrrrrrrk.',
    '.kRRRRRRRRk.',
    '..kkkkkkkk..',
  ], { r: '#c8443a', R: '#8f2f28', y: '#f2b134' }, {
    pivot: { x: 6, y: 9 }, tags: ['角色', '身体', '层级基准'],
  }),
  sp('ch_xiaoou_left_arm', '阿偶·左臂', 'character', 'skin', [
    'kkk',
    'krk',
    'krk',
    'krk',
    'krk',
    'krk',
    'ksk',
    'ksk',
    'kkk',
  ], { r: '#c8443a', s: '#f2c9a0' }, {
    pivot: { x: 1.5, y: 9 }, tags: ['角色', '左臂', '第37格故障件'],
  }),
  sp('ch_xiaoou_right_arm', '阿偶·右臂', 'character', 'skin', [
    'kkk',
    'krk',
    'krk',
    'krk',
    'krk',
    'krk',
    'krk',
    'ksk',
    'kkk',
  ], { r: '#c8443a', s: '#f2c9a0' }, {
    pivot: { x: 1.5, y: 9 }, tags: ['角色', '右臂'],
  }),
  sp('ch_xiaoou_legs', '阿偶·腿靴', 'character', 'skin', [
    '..kkkk..',
    '..khhk..',
    '..khhk..',
    '..khhk..',
    '.kkkkkk.',
    'khhhhhhk',
    'kkkkkkkk',
  ], { h: '#2d2f45' }, {
    pivot: { x: 4, y: 7 }, tags: ['角色', '腿'],
  }),

  // ============ 苔绿系 moss ============
  sp('tree_oak', '橡树', 'nature', 'moss', [
    '......kkkk......',
    '....kkggggkk....',
    '...kggggggggk...',
    '..kggGggggGggk..',
    '.kggggggggggggk.',
    '.kgGggggggggGgk.',
    'kgggggglgggggggk',
    'kggGggggggggGggk',
    '.kggggggggggggk.',
    '..kggggggggggk..',
    '...kkggggggkk...',
    '......kttk......',
    '......kttk......',
    '.....kttttk.....',
    '.....kttttk.....',
    '....kkttttkk....',
    '...kkkkkkkkkk...',
    '..kk......kk....',
  ], { g: '#2f6b3f', G: '#3f8f4f', l: '#57b35e', t: '#6b4a2f' }, { tags: ['大树', '背景中景'] }),
  sp('tree_pine', '松树', 'nature', 'moss', [
    '.......kk.......',
    '......kGGk......',
    '.....kGggGk.....',
    '....kGggggGk....',
    '...kGggGgggGk...',
    '..kGGggggggGGk..',
    '.....kGgggGk....',
    '....kGgggggGk...',
    '...kGggGggggGk..',
    '..kGGgggggggGGk.',
    '.kGGggggGggggGGk',
    'kGGggggggggGGk',
    '......kttk......',
    '......kttk......',
    '.....kkttkk.....',
  ], { G: '#3f8f4f', g: '#274d33', t: '#4a3220' }, { tags: ['针叶树'] }),
  sp('bush', '灌木', 'nature', 'moss', [
    '...kkkk....',
    '..kggggk...',
    '.kggGgggk..',
    'kggggggggk.',
    'kgGggggGggk',
    'kgggggggggk',
    '.kkkkkkkkk.',
  ], { g: '#2f6b3f', G: '#57b35e' }),
  sp('grass_tuft', '草簇', 'nature', 'moss', [
    '.k...k...k.',
    '.gk..gk..gk',
    '.ggkggkgggk',
    '..gggggggg.',
    '...kkkkkk..',
  ], { g: '#3f8f4f', G: '#57b35e' }),
  sp('fern', '蕨叶', 'nature', 'moss', [
    '..k....k..',
    '.kGk..kGk.',
    '.kGGkkGGk.',
    'kGGGGGGGGk',
    '.kGGGGGGk.',
    '..kGGGGk..',
    '...kGGk...',
    '....kk....',
  ], { G: '#3f8f4f', g: '#2f6b3f' }),
  sp('reed', '芦苇', 'nature', 'moss', [
    '..k....k..',
    '..t....t..',
    '.ktk..ktk.',
    '.ktk..ktk.',
    '..t....t..',
    '..t....t..',
    '.ktk..ktk.',
    '.kGk..kGk.',
    'kGGk..kGGk',
    'kkkk..kkkk',
  ], { t: '#8a5f3c', G: '#3f8f4f' }),

  // ============ 土褐系 earth ============
  sp('fence_seg', '栅栏段', 'prop', 'earth', [
    'k..kkkk..k',
    'tk.kttk.kt',
    'tk.kttk.kt',
    'kkkkkkkkkk',
    'kttttttttk',
    'kttttttttk',
    'kkkkkkkkkk',
    'tk.kttk.kt',
    'tk.kttk.kt',
    'k..kkkk..k',
  ], { t: '#8a5f3c' }),
  sp('rock', '岩石', 'prop', 'earth', [
    '....kkkk....',
    '...kssssk...',
    '..kssSSssk..',
    '.kssSSSSssk.',
    'ksssSSSSsssk',
    'kssssssssssk',
    '.kssssssssk.',
    '..kkkkkkkk..',
  ], { s: '#a97c50', S: '#d9b98a' }),
  sp('crate', '木箱', 'prop', 'earth', [
    'kkkkkkkkk',
    'ktttttttk',
    'ktkkkkktk',
    'ktktttk tk'.replace(' ', ''),
    'ktktttktk',
    'ktkkkkktk',
    'ktttttttk',
    'kTTTTTTTk',
    'kkkkkkkkk',
  ], { t: '#8a5f3c', T: '#6b4a2f' }),
  sp('barrel', '木桶', 'prop', 'earth', [
    '..kkkkkk..',
    '.kTTTTTTk.',
    'kTttttttTk',
    'kTkkkkkkTk',
    'kTttttttTk',
    'kTttttttTk',
    'kTkkkkkkTk',
    'kTttttttTk',
    '.kTTTTTTk.',
    '..kkkkkk..',
  ], { t: '#a97c50', T: '#6b4a2f' }),
  sp('signpost', '路牌', 'prop', 'earth', [
    '..kkkkkkkk..',
    '.kttttttttk.',
    '.ktTTTTTTtk.',
    '.kttttttttk.',
    '..kkkkkkkk..',
    '.....tk.....',
    '.....tk.....',
    '.....tk.....',
    '....kttk....',
    '....kkkk....',
    '...kkkkkk...',
    '..kk....kk..',
  ], { t: '#8a5f3c', T: '#d9b98a' }),
  sp('cottage', '村口小屋', 'prop', 'earth', [
    '........kkkkkkkk........',
    '......kkrrrrrrrrkk......',
    '....kkrrrrrrrrrrrrkk....',
    '...krrrrrrrrrrrrrrrrk...',
    '..krrRrrrrrrrrrrRrrrk...',
    '.kkkkkkkkkkkkkkkkkkkkkk.',
    '..kttttttttttttttttttk..',
    '..ktttyyttttttyytttttk..',
    '..ktttyWyttttttyWytttk..',
    '..ktttyyyttttttyyytttk..',
    '..kttttttttktttttttttk..',
    '..kttttttttktttttttttk..',
    '..ktttttttkkkktttttttk..',
    '..ktttttttkrrktttttttk..',
    '..ktttttttkrrktttttttk..',
    '..ktttttttkkkktttttttk..',
    '..kTTTTTTTTTTTTTTTTTTk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
  ], { r: '#4a4488', R: '#2e2a5e', t: '#8a5f3c', T: '#6b4a2f', y: '#f2b134', W: '#fff3c4' }, {
    tags: ['建筑', '中景', '暖窗'],
  }),

  // ============ 暖光系 glow ============
  sp('lantern_post', '灯笼柱', 'prop', 'glow', [
    '...kkkk...',
    '..kYYYYk..',
    '..kYWWYk..',
    '..kYYYYk..',
    '...kkkk...',
    '....kk....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '...kttk...',
    '..kkkkkk..',
  ], { Y: '#f2b134', W: '#fff3c4', t: '#4a3220' }, { tags: ['灯光', '粒子锚点'] }),
  sp('campfire', '篝火', 'prop', 'glow', [
    '....kYYk....',
    '...kYWWYk...',
    '..kYWWWYYk..',
    '..kYWWWWYk..',
    '.kYYWWWWYYk.',
    '.kYYYYYYYYk.',
    '..kkttttkk..',
    '.kttttttttk.',
    'kttTttttTttk',
    'kkkkkkkkkkkk',
  ], { Y: '#e08a1e', W: '#fff3c4', t: '#6b4a2f', T: '#4a3220' }),
  sp('torch', '火把', 'prop', 'glow', [
    '...kYYk...',
    '..kYWWYk..',
    '..kYWYYk..',
    '...kYYk...',
    '....kk....',
    '....tt....',
    '....tt....',
    '....tt....',
    '...kttk...',
    '...kkkk...',
  ], { Y: '#f2b134', W: '#ffe9a8', t: '#6b4a2f' }),

  // ============ 水蓝 / 夜幕 / 中性强调 ============
  sp('water_pool', '水洼', 'nature', 'water', [
    '...kkkkkkkkkk...',
    '.kkwwwwwwwwwwkk.',
    'kwwwwWwwwwwwwwk.',
    'kwwwWwwwwwwWwwk.',
    'kwwwwwwwwwwwwwwk',
    '.kkwwwwwwwwwwkk.',
    '...kkkkkkkkkk...',
  ], { w: '#2b6a8f', W: '#4fa8d8' }),
  sp('lily', '睡莲', 'nature', 'water', [
    '...kkk...',
    '..kGGk...',
    '.kGpGGk..',
    'kGGppGGk.',
    '.kGGGGk..',
    '..kkkk...',
  ], { G: '#3f8f4f', p: '#e879a8' }),
  sp('moon', '月亮', 'nature', 'night', [
    '...kkkkk...',
    '..kYYYYYk..',
    '.kYYYYYYYk.',
    '.kYYkkYYYk.',
    'kYYkkkYYYYk',
    'kYYYYkYYYYk',
    'kYYYYYYYYYk',
    '.kYYYYYYYk.',
    '.kYYYYYYk..',
    '..kYYYYk...',
    '...kkkk....',
  ], { Y: '#fff3c4' }),
  sp('cloud', '像素云', 'nature', 'neutral', [
    '....kkkk......',
    '..kkwwwwkk....',
    '.kwwwwwwwwkk..',
    'kwwwwwwwwwwwk.',
    'kwwwwwwwwwwwwk',
    '.kkwwwwwwwwkk.',
    '..kkkkkkkkkk..',
  ], { w: '#f4f0e6' }),
  sp('flower_pink', '粉花', 'nature', 'neutral', [
    '..ppp..',
    '.pPpPp.',
    'pppyppp',
    '.pPpPp.',
    '..ppp..',
    '...g...',
    '..ggg..',
    '...g...',
    '..ggg..',
  ], { p: '#e879a8', P: '#f4b8d4', y: '#f2e04a', g: '#3f8f4f' }),
  sp('flower_yellow', '黄花', 'nature', 'neutral', [
    '..yyy..',
    '.yYyYy.',
    'yyyw yyy'.replace(' ', ''),
    '.yYyYy.',
    '..yyy..',
    '...g...',
    '..ggg..',
    '...g...',
  ], { y: '#f2e04a', Y: '#ffd166', w: '#fff3c4', g: '#3f8f4f' }),
  sp('mushroom', '蘑菇', 'nature', 'neutral', [
    '...kkkk...',
    '..krrrrk..',
    '.krWrrrWk.',
    'krrrrrrrrk',
    'krWrrrWrrk',
    '.kkkkkkkk.',
    '..ksssk...',
    '..sSSs....',
    '.kssssk...',
    '.kkkkkk...',
  ], { r: '#c8443a', W: '#f4f0e6', s: '#f2c9a0', S: '#d99e6e' }),
  sp('crystal', '青碧水晶', 'prop', 'neutral', [
    '...kk...',
    '..kCc k..'.replace(' ', ''),
    '.kCCCCk.',
    'kCCcCCCk',
    'kCCCCCCk',
    '.kCCCCk.',
    '..kCCk..',
    '...kk...',
  ], { C: '#7fd8c4', c: '#a8f0e4' }),
  sp('pebble', '碎石', 'nature', 'neutral', [
    '..kkk...',
    '.kSSSk..',
    'kSSSSSk.',
    '.kkkkk..',
  ], { S: '#9aa0b8' }),
];

export const SPRITE_MAP: Record<string, PixelSprite> = Object.fromEntries(SPRITES.map((s) => [s.id, s]));

/** 把像素图栅格化到离屏 canvas（1 字符 = 1 像素），供 ECharts image 元素与导出复用 */
export function rasterizeSprite(sprite: PixelSprite, scale = 1): HTMLCanvasElement {
  const w = Math.max(...sprite.map.map((r) => r.length));
  const h = sprite.map.length;
  const cv = document.createElement('canvas');
  cv.width = w * scale;
  cv.height = h * scale;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    const row = sprite.map[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ' || ch === '') continue;
      const hex = sprite.colors[ch];
      if (!hex) continue;
      ctx.fillStyle = hex;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return cv;
}

/** 纯色像素块（色板拖入）：8×8，带 1px 轮廓与明暗边，颜色严格取色板 */
export function makeColorTileSprite(hex: string): PixelSprite {
  const light = shadeLocal(hex, 0.28);
  const dark = shadeLocal(hex, -0.28);
  const map = [
    'kkkkkkkk',
    'kllllllk',
    'klhhhh lk'.replace(' ', ''),
    'klhhhhhk',
    'klhhhhhk',
    'klhhhhhk',
    'kddddddk',
    'kkkkkkkk',
  ];
  return {
    id: `tile_${hex.replace('#', '')}`,
    name: `色板块 ${hex}`,
    category: 'tile',
    family: 'neutral',
    map,
    colors: { k: OUT, l: light, h: hex, d: dark },
  };
}

function shadeLocal(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt); g = Math.round(g + (255 - g) * amt); b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt)); g = Math.round(g * (1 + amt)); b = Math.round(b * (1 + amt));
  }
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function spritePixelSize(sprite: PixelSprite): { w: number; h: number } {
  return { w: Math.max(...sprite.map.map((r) => r.length)), h: sprite.map.length };
}
