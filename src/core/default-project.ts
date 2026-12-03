import type { ProjectState, Track, Keyframe } from './types';
import { makeKeyId } from './types';

/**
 * 默认示例工程：
 *  - 主美已搭好夜晚营地场景：篝火在左 (300, 400)，旗帜在右 (690, 330)
 *  - 循环 2.0s @ 30fps = 60 帧
 *  - 动效美术已完成第一版调校：
 *      火光亮度 12 个关键帧，忽明忽暗，首帧=末帧=0.72（循环不跳）
 *      旗帜幅度 8 个关键帧 + 相位 7 个关键帧，首尾对齐
 *  - 火光与旗帜共用 cyclesPerLoop = 3 的节奏时钟（每循环 3 个起伏周期 ≈ 1.5Hz）
 */

function kf(frame: number, v: number): Keyframe {
  return { id: makeKeyId('kf'), frame, v };
}

function buildTracks(): ProjectState['tracks'] {
  const fire: Track = {
    id: 'fire.brightness',
    target: 'fire',
    property: 'brightness',
    label: '火光亮度',
    shortLabel: '火光',
    color: '#ff9a3d',
    kind: 'amp',
    min: 0,
    max: 1,
    unit: '%',
    interp: 'smooth',
    // 亮度幅度曲线：基底 0.62，叠加不规则闪烁；frame 0 与 59 均为 0.72
    keys: [
      kf(0, 0.72),
      kf(4, 0.95),
      kf(8, 0.61),
      kf(12, 0.88),
      kf(17, 0.55),
      kf(22, 0.92),
      kf(27, 0.66),
      kf(31, 1.0),
      kf(36, 0.70),
      kf(41, 0.86),
      kf(46, 0.58),
      kf(52, 0.90),
      kf(56, 0.78),
      kf(59, 0.72),
    ],
  };

  const flagAmp: Track = {
    id: 'flag.amplitude',
    target: 'flag',
    property: 'amplitude',
    label: '旗帜摆动幅度',
    shortLabel: '旗幅',
    color: '#4cc9f0',
    kind: 'amp',
    min: 0,
    max: 1,
    unit: '%',
    interp: 'smooth',
    // 幅度包络：风一阵一阵，首末同为 0.55
    keys: [
      kf(0, 0.55),
      kf(6, 0.78),
      kf(12, 0.62),
      kf(18, 0.92),
      kf(26, 0.70),
      kf(34, 0.85),
      kf(42, 0.60),
      kf(50, 0.80),
      kf(59, 0.55),
    ],
  };

  const flagPhase: Track = {
    id: 'flag.phase',
    target: 'flag',
    property: 'phase',
    label: '旗帜摆动相位',
    shortLabel: '相位',
    color: '#b388ff',
    kind: 'phase',
    min: 0,
    max: 360,
    unit: '°',
    interp: 'linear',
    // 相位漂移（度），用于让波峰沿旗面推进；首尾同为 0
    keys: [
      kf(0, 0),
      kf(10, 40),
      kf(20, 90),
      kf(30, 150),
      kf(40, 220),
      kf(50, 300),
      kf(59, 360),
    ],
  };

  return {
    'fire.brightness': fire,
    'flag.amplitude': flagAmp,
    'flag.phase': flagPhase,
  };
}

export function createDefaultProject(): ProjectState {
  return {
    schema: 1,
    projectName: '营地篝火 · 循环动效',
    loop: { durationSec: 2, fps: 30 },
    rhythm: {
      cyclesPerLoop: 3,
      beatsPerLoop: 6,
      linked: true,
    },
    seamLinked: true,
    scene: {
      objects: {
        fire: {
          id: 'fire',
          name: '篝火',
          type: 'campfire',
          x: 312,
          y: 470,
          scale: 1,
          glowRadius: 150,
          flameScale: 1,
        },
        flag: {
          id: 'flag',
          name: '战旗',
          type: 'flag',
          x: 700,
          y: 470,
          scale: 1,
          poleHeight: 236,
          width: 150,
          height: 96,
          spatialCycles: 1.6,
        },
      },
    },
    tracks: buildTracks(),
  };
}

/** 深拷贝（结构化克隆在现代浏览器与 Node 均可用） */
export function cloneProject(p: ProjectState): ProjectState {
  return structuredClone(p);
}
