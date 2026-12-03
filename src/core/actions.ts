import type { ProjectState, TrackId, ObjectId, Keyframe, Track } from './types';
import { totalFramesOf, clamp, makeKeyId } from './types';
import { alignSeam, rhythmGridFrames } from './sampling';
import { store } from './store';
import { showToast } from '../ui/toast';

/**
 * 领域操作：组件只调用这里的语义化动作，统一处理历史、协同广播与首尾联动。
 */

function N(): number {
  return store.totalFrames;
}

function track(id: TrackId): Track {
  return store.state.tracks[id];
}

/** 在指定帧写入关键帧（同帧已存在则更新值），返回关键帧 id */
export function upsertKeyframe(
  trackId: TrackId,
  frame: number,
  value: number,
  opts: { record?: boolean; select?: boolean } = {},
): string {
  const total = N();
  const f = clamp(Math.round(frame), 0, total - 1);
  const t = track(trackId);
  const v = clamp(value, t.min, t.max);

  let keyId = '';
  const apply = (draft: ProjectState) => {
    const tr = draft.tracks[trackId];
    const existing = tr.keys.find((k) => k.frame === f);
    if (existing) {
      existing.v = v;
      keyId = existing.id;
    } else {
      const k: Keyframe = { id: makeKeyId(trackId.slice(0, 3)), frame: f, v };
      tr.keys.push(k);
      tr.keys.sort((a, b) => a.frame - b.frame);
      keyId = k.id;
    }
    applySeamMirror(draft, trackId, f, v);
  };

  if (opts.record === false) {
    store.liveMutate(apply);
  } else {
    store.updateProject(`编辑 ${t.label} 关键帧`, apply);
  }
  if (opts.select !== false && keyId) {
    store.setSelection({ kind: 'keyframe', trackId, keyId });
  }
  return keyId;
}

/** 拖拽中移动/改值（高频，不入历史） */
export function dragKeyframe(
  trackId: TrackId,
  keyId: string,
  frame: number,
  value: number,
): void {
  const total = N();
  const f = clamp(Math.round(frame), 0, total - 1);
  const t = track(trackId);
  const v = clamp(value, t.min, t.max);
  store.liveMutate((draft) => {
    const tr = draft.tracks[trackId];
    const k = tr.keys.find((x) => x.id === keyId);
    if (!k) return;
    k.frame = f;
    k.v = v;
    tr.keys.sort((a, b) => a.frame - b.frame);
    applySeamMirror(draft, trackId, f, v, keyId);
  });
}

/** 拖拽结束：处理同帧合并 + 收尾广播（历史快照在 dragstart 时已记录） */
export function finishKeyframeDrag(trackId: TrackId, keyId: string): void {
  store.liveMutate((draft) => {
    const tr = draft.tracks[trackId];
    const k = tr.keys.find((x) => x.id === keyId);
    if (!k) return;
    // 同帧合并：保留被拖关键帧，删除同帧其它关键帧
    const dupes = tr.keys.filter((x) => x.id !== keyId && x.frame === k.frame);
    if (dupes.length) {
      tr.keys = tr.keys.filter((x) => !dupes.includes(x));
    }
    tr.keys.sort((a, b) => a.frame - b.frame);
  });
  store.afterInteraction();
}

/** 编辑选中关键帧的帧号/值（检查器输入框） */
export function editSelectedKeyframe(patch: Partial<Pick<Keyframe, 'frame' | 'v'>>): void {
  const sel = store.selection;
  if (!sel || sel.kind !== 'keyframe') return;
  const { trackId, keyId } = sel;
  store.updateProject('修改关键帧', (draft) => {
    const tr = draft.tracks[trackId];
    const k = tr.keys.find((x) => x.id === keyId);
    if (!k) return;
    if (patch.frame !== undefined) k.frame = clamp(Math.round(patch.frame), 0, N() - 1);
    if (patch.v !== undefined) k.v = clamp(patch.v, tr.min, tr.max);
    tr.keys.sort((a, b) => a.frame - b.frame);
    applySeamMirror(draft, trackId, k.frame, k.v, keyId);
  });
}

/** 检查器滑块拖拽中的高频实时编辑（不入历史，pointerdown 时已 checkpoint） */
export function liveEditSelectedKeyframe(patch: Partial<Pick<Keyframe, 'frame' | 'v'>>): void {
  const sel = store.selection;
  if (!sel || sel.kind !== 'keyframe') return;
  const { trackId, keyId } = sel;
  store.liveMutate((draft) => {
    const tr = draft.tracks[trackId];
    const k = tr.keys.find((x) => x.id === keyId);
    if (!k) return;
    if (patch.frame !== undefined) k.frame = clamp(Math.round(patch.frame), 0, totalFramesOf(draft.loop) - 1);
    if (patch.v !== undefined) k.v = clamp(patch.v, tr.min, tr.max);
    tr.keys.sort((a, b) => a.frame - b.frame);
    applySeamMirror(draft, trackId, k.frame, k.v, keyId);
  });
}

export function deleteSelectedKeyframe(): void {
  const sel = store.selection;
  if (!sel || sel.kind !== 'keyframe') return;
  const { trackId, keyId } = sel;
  const t = track(trackId);
  if (t.keys.length <= 1) {
    showToast('每条轨道至少保留一个关键帧', 'err');
    return;
  }
  store.updateProject('删除关键帧', (draft) => {
    const tr = draft.tracks[trackId];
    tr.keys = tr.keys.filter((k) => k.id !== keyId);
  });
  store.setSelection(null);
  showToast(`已删除「${t.label}」关键帧`);
}

export function setTrackInterp(trackId: TrackId, interp: Track['interp']): void {
  store.updateProject('切换插值方式', (draft) => {
    draft.tracks[trackId].interp = interp;
  });
}

/**
 * 首尾联动：开启 seamLinked 时，编辑 frame=0 或 frame=N-1 的关键帧，
 * 自动把同值镜像到另一端，保证循环接缝幅度一致。
 */
function applySeamMirror(
  draft: ProjectState,
  trackId: TrackId,
  frame: number,
  value: number,
  editedKeyId?: string,
): void {
  if (!draft.seamLinked) return;
  const total = totalFramesOf(draft.loop);
  const tr = draft.tracks[trackId];
  const firstFrame = 0;
  const lastFrame = total - 1;
  if (frame !== firstFrame && frame !== lastFrame) return;
  const targetFrame = frame === firstFrame ? lastFrame : firstFrame;
  let other = tr.keys.find((k) => k.frame === targetFrame);
  if (!other) {
    other = { id: makeKeyId('seam'), frame: targetFrame, v: value };
    tr.keys.push(other);
  } else if (editedKeyId && other.id === editedKeyId) {
    return;
  } else {
    other.v = value;
  }
}

/** 一键对齐单条轨道首尾（取两端均值，并补齐端点关键帧） */
export function alignTrackSeam(trackId: TrackId): void {
  store.updateProject('首尾帧对齐', (draft) => {
    draft.tracks[trackId].keys = alignSeam(draft.tracks[trackId], totalFramesOf(draft.loop), 'average');
  });
  showToast(`「${track(trackId).label}」首尾幅度已对齐`, 'ok');
}

/** 一键对齐全部轨道 */
export function alignAllSeams(): void {
  store.updateProject('全部首尾对齐', (draft) => {
    (Object.keys(draft.tracks) as TrackId[]).forEach((id) => {
      draft.tracks[id].keys = alignSeam(draft.tracks[id], totalFramesOf(draft.loop), 'average');
    });
  });
  showToast('三条轨道首尾帧幅度已全部对齐，循环不会跳', 'ok');
}

export function toggleSeamLinked(): void {
  store.updateProject('切换首尾联动', (draft) => {
    draft.seamLinked = !draft.seamLinked;
    // 开启时立即把现有端点对齐一次
    if (draft.seamLinked) {
      (Object.keys(draft.tracks) as TrackId[]).forEach((id) => {
        draft.tracks[id].keys = alignSeam(draft.tracks[id], totalFramesOf(draft.loop), 'average');
      });
    }
  });
}

/** 场景对象变换（主美） */
export function updateObject(
  objectId: ObjectId,
  patch: Record<string, number>,
  mode: 'live' | 'commit' = 'commit',
): void {
  const apply = (draft: ProjectState) => {
    const obj = draft.scene.objects[objectId];
    Object.assign(obj, patch);
    // 约束在设计画布内
    obj.x = clamp(obj.x, 30, 930);
    obj.y = clamp(obj.y, 180, 530);
  };
  if (mode === 'live') store.liveMutate(apply);
  else store.updateProject('调整场景对象', apply);
}

/** 循环 / 节奏配置 */
export function updateLoop(patch: Partial<ProjectState['loop']>): void {
  store.updateProject('修改循环参数', (draft) => {
    Object.assign(draft.loop, patch);
    draft.loop.durationSec = clamp(draft.loop.durationSec, 0.5, 10);
    draft.loop.fps = [24, 30, 60].includes(draft.loop.fps) ? draft.loop.fps : 30;
  });
  // 帧数变化后，若开启首尾联动则重新对齐端点
  if (store.state.seamLinked) {
    store.updateProject('循环帧数变化后重新对齐', (draft) => {
      (Object.keys(draft.tracks) as TrackId[]).forEach((id) => {
        draft.tracks[id].keys = alignSeam(draft.tracks[id], totalFramesOf(draft.loop), 'average');
      });
    });
  }
}

export function updateRhythm(patch: Partial<ProjectState['rhythm']>): void {
  store.updateProject('调整节奏', (draft) => {
    Object.assign(draft.rhythm, patch);
    draft.rhythm.cyclesPerLoop = clamp(Math.round(draft.rhythm.cyclesPerLoop), 1, 8);
    draft.rhythm.beatsPerLoop = clamp(Math.round(draft.rhythm.beatsPerLoop), 2, 16);
  });
}

/**
 * 一键节奏匹配：按共享节奏网格重建三条轨道的关键帧曲线（确定性模板），
 * 保证火光与旗帜使用完全相同的帧网格与周期数；首尾严格对齐。
 * 美术之后仍可逐帧微调。
 */
export function applyRhythmTemplate(): void {
  const p = store.state;
  const Nf = totalFramesOf(p.loop);
  const c = p.rhythm.cyclesPerLoop;

  const grid = rhythmGridFrames(Nf, c, 2); // 每周期 2 个点（峰/谷）
  const seamV = 0.68;

  const fireKeys: Keyframe[] = grid.map((f, i) => {
    const phase = (i % 2 === 0) ? 1 : 0;
    // 峰点亮度高、谷点低，加一点确定性不规则避免机械
    const wobble = 0.08 * Math.sin(i * 1.7);
    const v = phase ? clamp(0.88 + wobble, 0.7, 1) : clamp(0.52 + wobble, 0.35, 0.7);
    return { id: makeKeyId('rf'), frame: f === Nf - 1 ? Nf - 1 : f, v: f === 0 || f === Nf - 1 ? seamV : v };
  });
  // 确保端点帧存在且同值
  ensureEndpoint(fireKeys, 0, seamV);
  ensureEndpoint(fireKeys, Nf - 1, seamV);

  const ampKeys: Keyframe[] = grid.map((f, i) => {
    const swell = 0.5 + 0.32 * (0.5 + 0.5 * Math.sin((i / grid.length) * Math.PI * 2 * 1.5));
    const v = clamp(swell + 0.06 * Math.sin(i * 2.1), 0.35, 0.95);
    return { id: makeKeyId('ra'), frame: f, v: f === 0 || f === Nf - 1 ? 0.6 : v };
  });
  ensureEndpoint(ampKeys, 0, 0.6);
  ensureEndpoint(ampKeys, Nf - 1, 0.6);

  const phaseKeys: Keyframe[] = [];
  const phaseSteps = c * 2;
  for (let i = 0; i <= phaseSteps; i++) {
    const f = Math.round((i / phaseSteps) * (Nf - 1));
    phaseKeys.push({ id: makeKeyId('rp'), frame: f, v: (i / phaseSteps) * 360 });
  }
  phaseKeys[phaseKeys.length - 1].v = 360; // 相位周期闭合（360≡0）

  store.updateProject('一键节奏匹配', (draft) => {
    draft.rhythm.linked = true;
    draft.tracks['fire.brightness'].keys = sortKeys(fireKeys);
    draft.tracks['flag.amplitude'].keys = sortKeys(ampKeys);
    draft.tracks['flag.phase'].keys = sortKeys(phaseKeys);
  });
  store.setSelection(null);
  showToast(`已按 ${c} 周期/循环 重建火光与旗帜关键帧，节奏锁定`, 'ok', 3000);
}

function ensureEndpoint(keys: Keyframe[], frame: number, v: number): void {
  const existing = keys.find((k) => k.frame === frame);
  if (existing) existing.v = v;
  else keys.push({ id: makeKeyId('se'), frame, v });
}

function sortKeys(keys: Keyframe[]): Keyframe[] {
  return keys.sort((a, b) => a.frame - b.frame);
}

/** 工作流完成度（供左侧清单） */
export function workflowStatus(p: ProjectState): { label: string; done: boolean; detail: string }[] {
  const Nf = totalFramesOf(p.loop);
  const fireCount = p.tracks['fire.brightness'].keys.length;
  const flagAmpCount = p.tracks['flag.amplitude'].keys.length;
  const phaseCount = p.tracks['flag.phase'].keys.length;
  const seamOk = (['fire.brightness', 'flag.amplitude'] as TrackId[]).every((id) => {
    const t = p.tracks[id];
    const k0 = t.keys.find((k) => k.frame === 0);
    const kN = t.keys.find((k) => k.frame === Nf - 1);
    return !!k0 && !!kN && Math.abs(k0.v - kN.v) < 0.02;
  });
  return [
    {
      label: '主美搭建场景 · 定 2 秒循环',
      done: p.loop.durationSec === 2,
      detail: `篝火 (${p.scene.objects.fire.x}, ${p.scene.objects.fire.y}) · 旗帜 (${p.scene.objects.flag.x}, ${p.scene.objects.flag.y}) · ${p.loop.durationSec}s/${p.loop.fps}fps`,
    },
    {
      label: '美术给火光加闪烁关键帧',
      done: fireCount >= 4,
      detail: `火光亮度 ${fireCount} 个关键帧，可逐帧微调幅度`,
    },
    {
      label: '美术给旗帜加摆动 / 相位关键帧',
      done: flagAmpCount >= 3 && phaseCount >= 3,
      detail: `幅度 ${flagAmpCount} 帧 · 相位 ${phaseCount} 帧`,
    },
    {
      label: '首尾对齐 · 节奏匹配',
      done: seamOk && p.rhythm.linked,
      detail: seamOk ? `接缝已对齐 · 共享 ${p.rhythm.cyclesPerLoop} 周期时钟` : '待对齐首尾或锁定节奏',
    },
    {
      label: '导出关键帧说明 + 动效规范',
      done: false,
      detail: '点击顶栏「导出交接」生成 JSON 与 Markdown',
    },
  ];
}

export type { ObjectId };
