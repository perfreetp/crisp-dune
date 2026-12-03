/**
 * 场景环境动效工具 —— 核心数据模型
 * 所有坐标基于 960×540 的设计坐标系，舞台按容器等比缩放。
 */

export const DESIGN_WIDTH = 960;
export const DESIGN_HEIGHT = 540;

/** 循环默认参数：2 秒 @ 30fps = 60 帧 */
export const DEFAULT_LOOP_DURATION = 2;
export const DEFAULT_FPS = 30;

export type Role = 'lead' | 'animator';

export type ObjectId = 'fire' | 'flag';
export type TrackId = 'fire.brightness' | 'flag.amplitude' | 'flag.phase';
export type InterpMode = 'linear' | 'smooth';
export type ValueKind = 'amp' | 'phase';

/** 关键帧：frame 为整数帧（0 .. totalFrames-1），v 为轨道域内数值 */
export interface Keyframe {
  id: string;
  frame: number;
  /** amp 轨道：0..1 归一化幅度（导出时 ×100 为百分比）；phase 轨道：角度（度） */
  v: number;
}

export interface Track {
  id: TrackId;
  target: ObjectId;
  property: string;
  label: string;
  shortLabel: string;
  color: string;
  kind: ValueKind;
  /** 数值域（用于时间轴纵向映射与输入约束） */
  min: number;
  max: number;
  unit: string;
  interp: InterpMode;
  keys: Keyframe[];
}

export interface FireObject {
  id: 'fire';
  name: string;
  type: 'campfire';
  /** 锚点：石圈中心 / 地面位置 */
  x: number;
  y: number;
  scale: number;
  /** 主美可调的场景参数 */
  glowRadius: number;
  flameScale: number;
}

export interface FlagObject {
  id: 'flag';
  name: string;
  type: 'flag';
  /** 锚点：旗杆底部 / 地面位置 */
  x: number;
  y: number;
  scale: number;
  poleHeight: number;
  width: number;
  height: number;
  /** 旗帜布面上的空间波数（沿旗面的波浪周期数） */
  spatialCycles: number;
}

export type SceneObject = FireObject | FlagObject;

export interface LoopConfig {
  /** 循环时长（秒） */
  durationSec: number;
  fps: number;
}

export interface RhythmConfig {
  /** 每个循环内的共享节奏周期数（火光脉冲 / 旗帜载波共用同一时钟） */
  cyclesPerLoop: number;
  /** 时间轴节拍网格每循环拍数 */
  beatsPerLoop: number;
  /** 旗帜载波是否锁定共享节奏时钟（节奏匹配开关） */
  linked: boolean;
}

export interface ProjectState {
  schema: 1;
  projectName: string;
  loop: LoopConfig;
  rhythm: RhythmConfig;
  /** 首尾帧幅度联动（改首帧自动镜像末帧，保证循环不跳） */
  seamLinked: boolean;
  scene: {
    objects: {
      fire: FireObject;
      flag: FlagObject;
    };
  };
  tracks: Record<TrackId, Track>;
}

export type Selection =
  | { kind: 'object'; objectId: ObjectId }
  | { kind: 'keyframe'; trackId: TrackId; keyId: string }
  | null;

export interface PeerPresence {
  peerId: string;
  role: Role;
  label: string;
  lastSeen: number;
}

export interface ExportKeyframe {
  frame: number;
  timeSec: number;
  value: number;
  percent?: number;
  phaseDeg?: number;
}

export interface ExportTrack {
  id: TrackId;
  target: ObjectId;
  property: string;
  label: string;
  unit: string;
  kind: ValueKind;
  domain: { min: number; max: number };
  interpolation: InterpMode;
  seamAligned: boolean;
  keyframes: ExportKeyframe[];
}

export interface ExportStateMachine {
  initialState: string;
  states: { id: string; description: string }[];
  transitions: {
    from: string;
    to: string;
    durationMs: number;
    easing: string;
    note: string;
  }[];
}

export interface ExportDocument {
  meta: {
    tool: string;
    toolVersion: string;
    projectName: string;
    exportedAt: string;
    schema: 1;
  };
  loop: {
    durationSec: number;
    fps: number;
    totalFrames: number;
    mode: 'repeat';
    seamAligned: boolean;
  };
  rhythm: {
    cyclesPerLoop: number;
    beatsPerLoop: number;
    beatFrames: number;
    cycleHz: number;
    bpm: number;
    linked: boolean;
  };
  scene: {
    designSize: { width: number; height: number };
    objects: Record<ObjectId, unknown>;
  };
  tracks: ExportTrack[];
  runtimeFormulas: Record<string, string>;
  stateMachine: ExportStateMachine;
  handoff: {
    forProgrammer: string[];
    forLeadArtist: string[];
  };
}

/** 总帧数（循环长度以帧计） */
export function totalFramesOf(loop: LoopConfig): number {
  return Math.max(2, Math.round(loop.durationSec * loop.fps));
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function roundTo(v: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

let keySeq = 0;
export function makeKeyId(prefix = 'k'): string {
  keySeq += 1;
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${keySeq}-${rand}`;
}
