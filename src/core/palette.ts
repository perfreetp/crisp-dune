// 主美交付的风格参考标注（题目叙事中的"风格参考图 + 竞品截图"结论固化）
// 参考方向：16-bit 横版像素场景 + 黄昏村口；竞品截图共性：粗轮廓、有限色板、
// 同色系成组铺装饰、粒子层压在最前营造氛围。
import type { CameraSpec, PaletteColor, FamilyId } from './types';

export const ART_SPEC = {
  styleName: '暮色村口 · 16-bit 手绘像素',
  /** 像素密度标注：角色身高 24 美术像素格；1 格 = 导出 4px（@4x 交付） */
  pixelDensity: {
    unit: '美术像素格 (cell)',
    characterHeightCells: 24,
    tileCell: 1,
    exportScale: 4,
    sourcePng: '角色部件按 1:1 像素图绘制，导出 ×4，引擎内 FilterMode=Point(无过滤)',
    referencePpiNote: '风格参考图标注：远景元素 1 格 ≈ 参考图 2px；近景角色 1 格 ≈ 参考图 4px',
  },
  paletteRange: '全场景限定 36 色（28 个同色系家族色 + 8 个中性/强调色），禁止色板外取色；同色系装饰合并批次',
  camera: {
    aspect: '16:9',
    designViewport: '480 × 270 格',
    engineResolution: '960 × 540 逻辑分辨率（导出资源 @4x = 1920 × 1080）',
  },
};

export const CAMERA_SPEC: CameraSpec = {
  title: '策划镜头需求 · 阿偶小院',
  viewW: 960,
  viewH: 540,
  designW: 480,
  designH: 270,
  safeMargin: 20, // 格
  follow: '横版跟随主角阿偶（锚点 x=240 为构图中心），水平跟随，垂直固定；镜头不旋转',
  zoomRange: [1, 1.5],
  notes: [
    '16:9 横版，设计视口 480×270 像素格，安全区四边各留 20 格（UI/字幕不压场景）',
    '灰模构图：地平线 y≈158；角色站位 x=232~248，脚底 y=236，占画面高度约 9%（24/270）',
    '三层纵深：远景山/天 y 40~150；中景树/屋/栅栏 y 120~210；近景花草/路径 y 200~270',
    '镜头需求：开场固定全景 3s 后缓推到 1.25×；战斗/交互时允许 1.0~1.5× 缩放，锚点始终锁角色脚底',
    '粒子层（萤火/余烬）置于近景层之上、UI 之下；数量与扩散范围按关卡氛围档调节',
  ],
};

// 32 色主色板（6 个同色系家族）+ 中性色
export const PALETTE: PaletteColor[] = [
  // 苔绿植被 moss（5）
  { hex: '#274d33', name: '苔绿·深', family: 'moss', usage: '12% 树冠暗部/轮廓内' },
  { hex: '#2f6b3f', name: '苔绿', family: 'moss', usage: '18% 树冠/草主色' },
  { hex: '#3f8f4f', name: '草绿', family: 'moss', usage: '16% 草地/中叶' },
  { hex: '#57b35e', name: '嫩芽绿', family: 'moss', usage: '8% 草尖/亮叶' },
  { hex: '#a7e08a', name: '荧光草', family: 'moss', usage: '3% 高光/萤火映衬' },
  // 土褐木石 earth（5）
  { hex: '#4a3220', name: '褐·深', family: 'earth', usage: '8% 树干暗/土壤' },
  { hex: '#6b4a2f', name: '木褐', family: 'earth', usage: '10% 树干/栅栏' },
  { hex: '#8a5f3c', name: '土褐', family: 'earth', usage: '9% 泥路/木箱' },
  { hex: '#a97c50', name: '砂岩', family: 'earth', usage: '6% 石头亮面' },
  { hex: '#d9b98a', name: '浅土', family: 'earth', usage: '4% 路径高光' },
  // 水蓝 water（4）
  { hex: '#24506e', name: '水深', family: 'water', usage: '3% 夜水面' },
  { hex: '#2b6a8f', name: '水蓝', family: 'water', usage: '4% 溪流' },
  { hex: '#4fa8d8', name: '溪光', family: 'water', usage: '2% 水面反光' },
  { hex: '#a8e4f0', name: '水沫', family: 'water', usage: '1% 浪花' },
  // 夜幕紫 night（5）
  { hex: '#1d1a3a', name: '夜紫·底', family: 'night', usage: '10% 天空顶部' },
  { hex: '#2e2a5e', name: '暮紫', family: 'night', usage: '12% 天空中部' },
  { hex: '#4a4488', name: '霞紫', family: 'night', usage: '8% 天空下部/远山' },
  { hex: '#6f66b8', name: '山紫', family: 'night', usage: '5% 远山受光' },
  { hex: '#b9a8e8', name: '紫霭', family: 'night', usage: '2% 雾/云边' },
  // 暖光黄 glow（4）
  { hex: '#e08a1e', name: '灯火橙', family: 'glow', usage: '3% 灯笼/窗火' },
  { hex: '#f2b134', name: '暖黄', family: 'glow', usage: '4% 灯光主色' },
  { hex: '#ffd166', name: '蜜黄', family: 'glow', usage: '3% 火光亮面' },
  { hex: '#fff3c4', name: '焰心', family: 'glow', usage: '1% 火焰/萤火核心' },
  // 角色 skin / 红衣（5）
  { hex: '#f2c9a0', name: '肤色', family: 'skin', usage: '4% 阿偶脸/手' },
  { hex: '#d99e6e', name: '肤影', family: 'skin', usage: '2% 皮肤暗部' },
  { hex: '#b5774a', name: '肤深', family: 'skin', usage: '1% 轮廓阴影' },
  { hex: '#c8443a', name: '阿偶红', family: 'skin', usage: '6% 上衣/围巾主色（角色识别色）' },
  { hex: '#8f2f28', name: '红衣暗', family: 'skin', usage: '2% 衣服暗部' },
  // 中性 + 强调（8）
  { hex: '#17182b', name: '轮廓黑蓝', family: 'neutral', usage: '统一 1px 轮廓' },
  { hex: '#2d2f45', name: '暗部蓝灰', family: 'neutral', usage: '头发/靴子' },
  { hex: '#5b5e7a', name: '中灰', family: 'neutral', usage: '灰模/石' },
  { hex: '#9aa0b8', name: '浅灰', family: 'neutral', usage: '金属/刀' },
  { hex: '#f4f0e6', name: '纸白', family: 'neutral', usage: '眼白/云' },
  { hex: '#e879a8', name: '花粉', family: 'neutral', usage: '2% 花/花瓣强调' },
  { hex: '#f2e04a', name: '花黄', family: 'neutral', usage: '1% 花心强调' },
  { hex: '#7fd8c4', name: '青碧', family: 'neutral', usage: '1% 特效强调' },
];

export const FAMILY_META: Record<
  FamilyId,
  { label: string; color: string; desc: string; batchName: string }
> = {
  moss: { label: '苔绿系', color: '#3f8f4f', desc: '植被/草/树 —— 合并为植被批次', batchName: 'batch_moss_vegetation' },
  earth: { label: '土褐系', color: '#8a5f3c', desc: '木/石/土/栅栏 —— 合并为土木批次', batchName: 'batch_earth_woodstone' },
  water: { label: '水蓝系', color: '#2b6a8f', desc: '水面/溪流 —— 合并为水体批次', batchName: 'batch_water' },
  night: { label: '夜幕紫系', color: '#4a4488', desc: '远景/夜空 —— 合并为远景批次', batchName: 'batch_night_far' },
  glow: { label: '暖光黄系', color: '#f2b134', desc: '灯火/光效装饰 —— 合并为暖光批次', batchName: 'batch_glow_light' },
  skin: { label: '角色系', color: '#c8443a', desc: '阿偶部件（不参与装饰合并，保持层级独立）', batchName: 'char_xiaoou' },
  neutral: { label: '中性/强调', color: '#9aa0b8', desc: '轮廓/花/金属等 —— 按主色就近归入家族', batchName: 'batch_neutral' },
};

export function colorFamily(hex: string): FamilyId {
  const c = PALETTE.find((p) => p.hex.toLowerCase() === hex.toLowerCase());
  return c ? c.family : 'neutral';
}

export function shade(hex: string, amt: number): string {
  // amt: -1..1，向黑/白混合，用于纯色像素块的明暗边
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  }
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
