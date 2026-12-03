// 坑口预设：同坑标准器锈色分层方案（需求 6）
import type { BlendMode, BrushLayerParams, CinnabarParams } from '../types';

export interface PitPreset {
  id: string;
  name: string;
  /** 坑口描述 */
  desc: string;
  green: {
    colors: BrushLayerParams['colors'];
    thickness: number;
    feather: number;
    blend: BlendMode;
    opacity: number;
    grainScale: number;
  };
  earth: {
    colors: BrushLayerParams['colors'];
    thickness: number;
    feather: number;
    blend: BlendMode;
    opacity: number;
    grainScale: number;
  };
  cinnabar: {
    color: string;
    opacity: number;
    blend: BlendMode;
  };
}

export const PIT_PRESETS: PitPreset[] = [
  {
    id: 'baoji-cinnabar',
    name: '宝鸡坑 · 朱砂翠绿',
    desc: '关中干坑，贴骨翠绿坚实，浮土薄而泛白，常见朱砂结晶斑。',
    green: {
      colors: { base: '#3a8f5c', deep: '#1d5236', light: '#8fc9a0' },
      thickness: 0.62,
      feather: 10,
      blend: 'multiply',
      opacity: 0.9,
      grainScale: 2.2,
    },
    earth: {
      colors: { base: '#b8a074', deep: '#7d6643', light: '#e3d6b8' },
      thickness: 0.34,
      feather: 34,
      blend: 'soft-light',
      opacity: 0.7,
      grainScale: 3.4,
    },
    cinnabar: { color: '#b03a2e', opacity: 0.75, blend: 'source-over' },
  },
  {
    id: 'linfen-blue',
    name: '临汾坑 · 孔雀蓝绿',
    desc: '晋南水坑，蓝绿锈层叠丰厚，土锈灰白疏松，由字口根部外漫。',
    green: {
      colors: { base: '#2e8b86', deep: '#12454a', light: '#8fd0c8' },
      thickness: 0.78,
      feather: 14,
      blend: 'color-burn',
      opacity: 0.95,
      grainScale: 1.8,
    },
    earth: {
      colors: { base: '#c9c2ad', deep: '#8a8269', light: '#ece7d6' },
      thickness: 0.42,
      feather: 46,
      blend: 'multiply',
      opacity: 0.62,
      grainScale: 4.0,
    },
    cinnabar: { color: '#c0453a', opacity: 0.6, blend: 'soft-light' },
  },
  {
    id: 'gansu-dry',
    name: '陇右干坑 · 薄锈入骨',
    desc: '西北干坑，锈层薄而紧贴地章，土沁泛黄，几乎无朱砂。',
    green: {
      colors: { base: '#5d7a4e', deep: '#2e4027', light: '#a7bf92' },
      thickness: 0.32,
      feather: 8,
      blend: 'multiply',
      opacity: 0.8,
      grainScale: 2.6,
    },
    earth: {
      colors: { base: '#c2a878', deep: '#856d45', light: '#e6d8b4' },
      thickness: 0.55,
      feather: 40,
      blend: 'soft-light',
      opacity: 0.72,
      grainScale: 3.0,
    },
    cinnabar: { color: '#a93a30', opacity: 0.4, blend: 'source-over' },
  },
  {
    id: 'jiangnan-wet',
    name: '江南水坑 · 翡翠结壳',
    desc: '南方水坑，翡翠绿结壳成片，黑灰土锈覆压其上，边缘羽化明显。',
    green: {
      colors: { base: '#1f9d6b', deep: '#0c4a33', light: '#74d8a6' },
      thickness: 0.85,
      feather: 18,
      blend: 'overlay',
      opacity: 0.9,
      grainScale: 1.6,
    },
    earth: {
      colors: { base: '#6e6a60', deep: '#3d3b35', light: '#b3afa2' },
      thickness: 0.5,
      feather: 52,
      blend: 'multiply',
      opacity: 0.66,
      grainScale: 3.6,
    },
    cinnabar: { color: '#b54030', opacity: 0.55, blend: 'source-over' },
  },
];

export function getPreset(id: string): PitPreset | undefined {
  return PIT_PRESETS.find((p) => p.id === id);
}

/** 将预设的色彩/厚度方案写入层参数（保留遮罩与笔刷设置） */
export function applyPresetToBrushParams(
  params: BrushLayerParams,
  preset: NonNullable<PitPreset['green']>,
): BrushLayerParams {
  return {
    ...params,
    colors: { ...preset.colors },
    thickness: preset.thickness,
    feather: preset.feather,
    blend: preset.blend,
    opacity: preset.opacity,
    grainScale: preset.grainScale,
  };
}

export function applyPresetToCinnabar(
  params: CinnabarParams,
  preset: PitPreset['cinnabar'],
): CinnabarParams {
  return { ...params, color: preset.color, opacity: preset.opacity, blend: preset.blend };
}
