import type { ProjectState, Role, Selection, PeerPresence } from './types';
import { createDefaultProject, cloneProject } from './default-project';
import { totalFramesOf } from './types';

/**
 * StudioStore —— 全局单一数据源 + 极简响应式 + 历史栈 + 本地持久化 +
 * BroadcastChannel 双人协同（主美 / 美术两个标签页实时互相同步）。
 */

export type StoreEvent =
  | { kind: 'change'; source: 'local' | 'remote' | 'undo' | 'redo' }
  | { kind: 'tick'; frame: number }
  | { kind: 'selection' }
  | { kind: 'role' }
  | { kind: 'peers' }
  | { kind: 'history' };

type Listener = (e: StoreEvent) => void;

const STORAGE_KEY = 'scene-motion-studio:project:v1';
const ROLE_KEY = 'scene-motion-studio:role:v1';
const CHANNEL_NAME = 'scene-motion-studio:collab:v1';

interface CollabMessage {
  type: 'state' | 'presence' | 'hello' | 'request-state';
  from: string;
  role?: Role;
  label?: string;
  t?: number;
  state?: ProjectState;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export class StudioStore {
  state: ProjectState;
  selection: Selection = null;
  role: Role = 'lead';
  playing = true;
  /** 浮点帧位置，[0, totalFrames) */
  playhead = 0;
  peers: PeerPresence[] = [];

  readonly clientId: string;
  private listeners = new Set<Listener>();
  private channel: BroadcastChannel | null = null;
  private history: ProjectState[] = [];
  private future: ProjectState[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private presenceTimer: ReturnType<typeof setInterval> | null = null;
  private pruneTimer: ReturnType<typeof setInterval> | null = null;
  private peerMap = new Map<string, PeerPresence>();
  private initialized = false;

  constructor() {
    this.clientId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `c-${Math.random().toString(36).slice(2)}`;
    this.state = createDefaultProject();
    this.loadFromStorage();
    try {
      const r = safeStorage()?.getItem(ROLE_KEY);
      if (r === 'lead' || r === 'animator') this.role = r;
    } catch {
      /* ignore */
    }
  }

  /* ---------------- 订阅 ---------------- */

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: StoreEvent): void {
    this.listeners.forEach((fn) => {
      try {
        fn(e);
      } catch (err) {
        console.error('[store] listener error', err);
      }
    });
  }

  /* ---------------- 初始化 / 协同 ---------------- */

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.setupChannel();
    this.startPlayer();
    // 启动后广播一次 presence，并请求已有标签页回传状态
    this.postPresence();
    this.post({ type: 'hello', from: this.clientId, role: this.role, label: this.roleLabel() });
    this.presenceTimer = setInterval(() => this.postPresence(), 2000);
    this.pruneTimer = setInterval(() => this.prunePeers(), 1500);
    window.addEventListener('beforeunload', () => {
      try {
        this.channel?.close();
      } catch {
        /* ignore */
      }
    });
  }

  roleLabel(): string {
    return this.role === 'lead' ? '主美' : '动效美术';
  }

  private setupChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (ev: MessageEvent<CollabMessage>) => this.handleMessage(ev.data);
    } catch {
      this.channel = null;
    }
  }

  private post(msg: CollabMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      /* ignore */
    }
  }

  private postPresence(): void {
    this.post({
      type: 'presence',
      from: this.clientId,
      role: this.role,
      label: this.roleLabel(),
      t: Date.now(),
    });
  }

  private handleMessage(msg: CollabMessage | null | undefined): void {
    if (!msg || msg.from === this.clientId) return;
    switch (msg.type) {
      case 'hello':
      case 'request-state':
        // 新同事加入：把当前工程与 presence 发过去
        this.post({
          type: 'state',
          from: this.clientId,
          role: this.role,
          label: this.roleLabel(),
          t: Date.now(),
          state: this.state,
        });
        this.postPresence();
        break;
      case 'state':
        if (msg.state && msg.t && msg.t >= (this.lastRemoteT ?? 0)) {
          this.lastRemoteT = msg.t;
          this.state = msg.state;
          this.selection = this.sanitizeSelection(this.selection, this.state);
          this.emit({ kind: 'change', source: 'remote' });
          this.persist();
        }
        break;
      case 'presence': {
        if (!msg.from) break;
        this.peerMap.set(msg.from, {
          peerId: msg.from,
          role: msg.role ?? 'lead',
          label: msg.label ?? '同事',
          lastSeen: Date.now(),
        });
        this.peers = [...this.peerMap.values()];
        this.emit({ kind: 'peers' });
        break;
      }
    }
  }

  private lastRemoteT = 0;

  private prunePeers(): void {
    const now = Date.now();
    let changed = false;
    this.peerMap.forEach((p, id) => {
      if (now - p.lastSeen > 6000) {
        this.peerMap.delete(id);
        changed = true;
      }
    });
    if (changed) {
      this.peers = [...this.peerMap.values()];
      this.emit({ kind: 'peers' });
    }
  }

  /** 立即把当前状态广播给其他标签页（协同实时性） */
  broadcastNow(): void {
    this.post({
      type: 'state',
      from: this.clientId,
      role: this.role,
      label: this.roleLabel(),
      t: Date.now(),
      state: this.state,
    });
  }

  private scheduleBroadcast(): void {
    if (this.broadcastTimer) clearTimeout(this.broadcastTimer);
    this.broadcastTimer = setTimeout(() => this.broadcastNow(), 60);
  }

  /* ---------------- 持久化 ---------------- */

  private loadFromStorage(): void {
    const ls = safeStorage();
    if (!ls) return;
    try {
      const raw = ls.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as ProjectState;
      if (parsed && parsed.schema === 1 && parsed.tracks && parsed.scene?.objects) {
        this.state = parsed;
      }
    } catch {
      /* 损坏的存档则使用默认工程 */
    }
  }

  persist(): void {
    const ls = safeStorage();
    if (!ls) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        ls.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch {
        /* 配额或隐私模式下忽略 */
      }
    }, 300);
  }

  /* ---------------- 历史栈 ---------------- */

  /** 在一次离散交互开始前调用，记录可撤销快照 */
  checkpoint(label?: string): void {
    void label;
    this.history.push(cloneProject(this.state));
    if (this.history.length > 60) this.history.shift();
    this.future = [];
    this.emit({ kind: 'history' });
  }

  undo(): void {
    const prev = this.history.pop();
    if (!prev) return;
    this.future.push(cloneProject(this.state));
    this.state = prev;
    this.selection = this.sanitizeSelection(this.selection, this.state);
    this.emit({ kind: 'change', source: 'undo' });
    this.emit({ kind: 'history' });
    this.persist();
    this.broadcastNow();
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.history.push(cloneProject(this.state));
    this.state = next;
    this.selection = this.sanitizeSelection(this.selection, this.state);
    this.emit({ kind: 'change', source: 'redo' });
    this.emit({ kind: 'history' });
    this.persist();
    this.broadcastNow();
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }
  canRedo(): boolean {
    return this.future.length > 0;
  }

  /* ---------------- 状态编辑 ---------------- */

  /** 离散修改：记录历史 -> 修改 -> 通知 -> 持久化 -> 广播 */
  updateProject(label: string, fn: (draft: ProjectState) => void): void {
    this.checkpoint(label);
    fn(this.state);
    this.afterMutation();
  }

  /** 连续拖拽中的高频修改：不入历史，仅刷新 + 节流广播 */
  liveMutate(fn: (draft: ProjectState) => void): void {
    fn(this.state);
    this.emit({ kind: 'change', source: 'local' });
    this.persist();
    this.scheduleBroadcast();
  }

  /** 连续交互结束：补一次即时广播 */
  afterInteraction(): void {
    this.emit({ kind: 'change', source: 'local' });
    this.emit({ kind: 'history' });
    this.persist();
    this.broadcastNow();
  }

  private afterMutation(): void {
    this.selection = this.sanitizeSelection(this.selection, this.state);
    this.emit({ kind: 'change', source: 'local' });
    this.emit({ kind: 'history' });
    this.persist();
    this.broadcastNow();
  }

  resetProject(): void {
    this.checkpoint('重置为示例工程');
    this.state = createDefaultProject();
    this.playhead = 0;
    this.afterMutation();
  }

  private sanitizeSelection(sel: Selection, s: ProjectState): Selection {
    if (!sel) return null;
    if (sel.kind === 'object') {
      return s.scene.objects[sel.objectId] ? sel : null;
    }
    const track = s.tracks[sel.trackId];
    if (!track) return null;
    return track.keys.some((k) => k.id === sel.keyId) ? sel : null;
  }

  /* ---------------- 选择 / 角色 ---------------- */

  setSelection(sel: Selection): void {
    this.selection = sel;
    this.emit({ kind: 'selection' });
  }

  setRole(role: Role): void {
    if (this.role === role) return;
    this.role = role;
    try {
      safeStorage()?.setItem(ROLE_KEY, role);
    } catch {
      /* ignore */
    }
    this.emit({ kind: 'role' });
    this.postPresence();
    this.broadcastNow();
  }

  /* ---------------- 播放引擎 ---------------- */

  get totalFrames(): number {
    return totalFramesOf(this.state.loop);
  }

  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.lastTs = 0;
  }

  pause(): void {
    this.playing = false;
  }

  togglePlay(): void {
    this.playing ? this.pause() : this.play();
  }

  seek(frame: number): void {
    const N = this.totalFrames;
    this.playhead = ((frame % N) + N) % N;
    this.emit({ kind: 'tick', frame: this.playhead });
  }

  stepFrame(delta: number): void {
    this.pause();
    this.seek(Math.round(this.playhead) + delta);
  }

  private startPlayer(): void {
    const loop = (ts: number) => {
      this.rafId = requestAnimationFrame(loop);
      if (!this.playing) {
        this.lastTs = ts;
        return;
      }
      if (!this.lastTs) this.lastTs = ts;
      let dt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      // 切后台回来时避免大跳
      if (dt > 0.1) dt = 0.1;
      const N = this.totalFrames;
      this.playhead = (this.playhead + dt * this.state.loop.fps) % N;
      this.emit({ kind: 'tick', frame: this.playhead });
    };
    this.rafId = requestAnimationFrame(loop);
  }
}

/** 全局单例 */
export const store = new StudioStore();
