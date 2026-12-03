import { writable, derived, get } from 'svelte/store';
import { cubicBezier } from './easing.js';
import { lerpPose } from './pose.js';

export const TOTAL_FRAMES = 60;
export const FPS = 30;

const STAND = { hipL: 172, kneeL: 176, ankleL: 88, hipR: 172, kneeR: 176, ankleR: 88 };

// —— 关键帧:由私教动作要领生成,深蹲 = 下蹲 / 底部 / 起身 三段 ——
export const keyframes = writable([
  { id: 'kf0', frame: 0, name: '站立准备', cue: '挺胸收核心,杠铃置于斜方肌上', pose: { ...STAND } },
  { id: 'kf1', frame: 20, name: '下蹲', cue: '屈髋带动,膝盖沿脚尖方向推出', pose: { hipL: 118, kneeL: 128, ankleL: 79, hipR: 118, kneeR: 128, ankleR: 79 } },
  { id: 'kf2', frame: 36, name: '底部', cue: '大腿低于水平,重心压在足中,躯干刚性', pose: { hipL: 55, kneeL: 74, ankleL: 68, hipR: 55, kneeR: 74, ankleR: 68 } },
  { id: 'kf3', frame: 60, name: '起身', cue: '脚跟发力蹬地,髋膝同步伸展', pose: { ...STAND } },
]);

export const phaseNames = ['下蹲', '底部', '起身'];

// 每段的缓动曲线(贝塞尔控制点)
export const easings = writable([
  { x1: 0.45, y1: 0.05, x2: 0.6, y2: 1 },   // 下蹲:缓入出
  { x1: 0.25, y1: 0.1, x2: 0.6, y2: 1 },    // 底部:快速下沉到位
  { x1: 0.3, y1: 0, x2: 0.35, y2: 1 },      // 起身:启动稍缓后加速
]);

// 器械运动区间(杠铃/配重从哪帧开始动、到哪帧停),端点可绑定关键帧
export const equip = writable({ start: 2, end: 58, bindStart: 'kf0', bindEnd: 'kf3' });

export const currentFrame = writable(0);
export const playing = writable(false);
export const selectedKfId = writable('kf2');
export const selectedSeg = writable(0);
export const onionSkin = writable(true);
export const showForce = writable(true);
export const heelShare = writable(0.62); // 底部帧:后跟受力占比

// —— 派生 ——
export const segments = derived(keyframes, ($k) => {
  const segs = [];
  for (let i = 0; i < $k.length - 1; i++) {
    segs.push({ i, name: phaseNames[i] || `段${i + 1}`, a: $k[i], b: $k[i + 1] });
  }
  return segs;
});

export const selectedKf = derived([keyframes, selectedKfId], ([$k, $id]) =>
  $k.find((k) => k.id === $id) || $k[0]
);

// 底部帧 = 髋角最小的关键帧
export const bottomKf = derived(keyframes, ($k) =>
  $k.reduce((m, x) => (x.pose.hipL < m.pose.hipL ? x : m), $k[0])
);

// —— 姿态插值(带缓动) ——
export function interpolatePose(kfs, eas, f) {
  if (f <= kfs[0].frame) return { ...kfs[0].pose };
  const last = kfs[kfs.length - 1];
  if (f >= last.frame) return { ...last.pose };
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (f >= a.frame && f <= b.frame) {
      const t = (f - a.frame) / (b.frame - a.frame);
      const e = eas[i] ? cubicBezier(eas[i].x1, eas[i].y1, eas[i].x2, eas[i].y2)(t) : t;
      return lerpPose(a.pose, b.pose, e);
    }
  }
  return { ...last.pose };
}

// —— 动作 ——

/** 拖动关键帧:改变节奏;绑定到该帧的器械区间端点跟随移动 */
export function moveKeyframe(id, frame) {
  const kfs = get(keyframes);
  const i = kfs.findIndex((k) => k.id === id);
  if (i < 0) return;
  const lo = i > 0 ? kfs[i - 1].frame + 2 : 0;
  const hi = i < kfs.length - 1 ? kfs[i + 1].frame - 2 : TOTAL_FRAMES;
  const f = Math.round(Math.min(hi, Math.max(lo, frame)));
  keyframes.update((arr) => arr.map((k) => (k.id === id ? { ...k, frame: f } : k)));
  equip.update((eq) => {
    let { start, end } = eq;
    if (eq.bindStart === id) start = f;
    if (eq.bindEnd === id) end = f;
    if (end - start < 4) {
      if (eq.bindStart === id) end = start + 4;
      else start = end - 4;
    }
    return { ...eq, start, end };
  });
}

/**
 * 拖动器械区间端点(改长度):色带覆盖的关键帧按比例重新分配节奏时长。
 * snap 为拖动开始时的快照 { start, end, frames: {kfId: frame} }。
 */
export function applyEquipEdge(snap, edge, pos) {
  const oldLen = snap.end - snap.start;
  let s = edge === 'start' ? Math.min(pos, snap.end - 4) : snap.start;
  let e = edge === 'end' ? Math.max(pos, snap.start + 4) : snap.end;
  s = Math.max(0, Math.round(s));
  e = Math.min(TOTAL_FRAMES, Math.round(e));
  const scale = (e - s) / oldLen;
  keyframes.update((kfs) =>
    kfs.map((k) => {
      const of = snap.frames[k.id];
      if (of > snap.start && of < snap.end) {
        return { ...k, frame: Math.round(s + (of - snap.start) * scale) };
      }
      return k;
    })
  );
  equip.update((eq) => ({ ...eq, start: s, end: e }));
}

/** 整体平移器械区间(不改变长度、不动关键帧) */
export function shiftEquip(snap, newStart) {
  const len = snap.end - snap.start;
  const s = Math.round(Math.min(TOTAL_FRAMES - len, Math.max(0, newStart)));
  equip.update((eq) => ({ ...eq, start: s, end: s + len }));
}

/** 拖动结束后:端点吸附到附近关键帧并建立/解除绑定 */
export function rebindEquip() {
  const kfs = get(keyframes);
  equip.update((eq) => {
    const near = (pos) => {
      let best = null, bd = 1.6;
      for (const k of kfs) {
        const d = Math.abs(k.frame - pos);
        if (d < bd) { bd = d; best = k; }
      }
      return best;
    };
    const ks = near(eq.start), ke = near(eq.end);
    return {
      start: ks ? ks.frame : eq.start,
      end: ke ? ke.frame : eq.end,
      bindStart: ks ? ks.id : null,
      bindEnd: ke ? ke.id : null,
    };
  });
}

/** 修改选中关键帧的关节角度(可部分字段) */
export function updatePoseAngles(kfId, patch) {
  keyframes.update((kfs) =>
    kfs.map((k) => (k.id === kfId ? { ...k, pose: { ...k.pose, ...patch } } : k))
  );
}

export function setEasing(segIndex, bezier) {
  easings.update((arr) => arr.map((e, i) => (i === segIndex ? { ...e, ...bezier } : e)));
}

/** 跳转到上一个/下一个关键帧(用于"翻回上一帧叠着看") */
export function stepKeyframe(dir) {
  const kfs = get(keyframes);
  const f = get(currentFrame);
  let target;
  if (dir < 0) {
    target = [...kfs].reverse().find((k) => k.frame < f - 0.5) || kfs[0];
  } else {
    target = kfs.find((k) => k.frame > f + 0.5) || kfs[kfs.length - 1];
  }
  currentFrame.set(target.frame);
  selectedKfId.set(target.id);
}
