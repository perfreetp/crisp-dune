<template>
  <div class="panel" :class="{ collapsed: !open }">
    <div class="panel-head" @click="open = !open">
      <span class="dot" :class="metrics.inFlight ? 'live' : ''"></span>
      <strong>请求面板</strong>
      <span class="head-hint">{{ open ? '收起' : '展开' }}</span>
    </div>

    <div v-show="open" class="panel-body">
      <div class="metric-grid">
        <div class="metric">
          <div class="metric-num" :class="{ active: metrics.inFlight }">{{ metrics.inFlight }}</div>
          <div class="metric-label">在途请求</div>
        </div>
        <div class="metric">
          <div class="metric-num" :class="{ active: metrics.queued }" :title="queuedHint">{{ metrics.queued }}</div>
          <div class="metric-label">刷新排队</div>
        </div>
        <div class="metric">
          <div class="metric-num merged">{{ metrics.merged }}</div>
          <div class="metric-label">800ms 合并</div>
        </div>
        <div class="metric">
          <div class="metric-num cache">{{ metrics.cacheHits }}</div>
          <div class="metric-label">缓存命中</div>
        </div>
        <div class="metric">
          <div class="metric-num refresh">{{ metrics.refreshed }}</div>
          <div class="metric-label">Token 刷新</div>
        </div>
        <div class="metric">
          <div class="metric-num err">{{ metrics.relayed401 }}</div>
          <div class="metric-label">401 中转</div>
        </div>
      </div>

      <div class="panel-sub">
        <span>累计请求 {{ metrics.totalRequests }}</span>
        <button class="btn small" @click.stop="metrics.reset()">清零</button>
      </div>

      <div class="event-list">
        <div v-if="!metrics.recentEvents.length" class="empty" style="padding:18px 0">暂无请求事件</div>
        <div v-for="ev in metrics.recentEvents" :key="ev.id" class="event-row">
          <span class="event-time">{{ ev.time }}</span>
          <span class="tag" :class="eventClass(ev.type)">{{ eventLabel(ev.type) }}</span>
          <span class="event-detail">{{ ev.detail }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { useMetricsStore } from '@/stores/metrics';

const open = ref(true);
const metrics = useMetricsStore();

const queuedHint = computed(() =>
  metrics.queued ? `${metrics.queued} 个请求正在等待 token 刷新后按原顺序重放` : '无排队请求',
);

const LABELS: Record<string, string> = {
  request: '请求',
  merge: '合并',
  'cache-hit': '缓存',
  queue: '排队',
  refresh: '刷新',
};
function eventLabel(type: string) { return LABELS[type] || type; }
function eventClass(type: string) {
  return {
    merge: 'purple',
    'cache-hit': 'green',
    queue: 'amber',
    refresh: 'blue',
    request: 'gray',
  }[type] || 'gray';
}
</script>

<style scoped>
.panel {
  position: fixed; right: 18px; bottom: 18px; width: 380px; max-height: 62vh;
  background: #fff; border: 1px solid var(--line); border-radius: 12px;
  box-shadow: 0 12px 40px rgba(15, 25, 45, .22); z-index: 900;
  display: flex; flex-direction: column; overflow: hidden;
}
.panel.collapsed { width: 168px; max-height: none; }
.panel-head {
  display: flex; align-items: center; gap: 8px; padding: 11px 14px;
  cursor: pointer; background: #101a2c; color: #fff; user-select: none;
}
.head-hint { margin-left: auto; font-size: 12px; color: #9db0cc; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: #54627a; }
.dot.live { background: #34d399; box-shadow: 0 0 0 4px rgba(52,211,153,.2); animation: pulse 1.2s infinite; }
@keyframes pulse { 50% { box-shadow: 0 0 0 7px rgba(52,211,153,0); } }
.panel-body { display: flex; flex-direction: column; min-height: 0; }
.metric-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 12px; }
.metric { background: #f7f9fc; border-radius: 9px; padding: 10px 6px; text-align: center; }
.metric-num { font-size: 22px; font-weight: 800; color: var(--ink); }
.metric-num.active { color: var(--primary); }
.metric-num.merged { color: var(--purple); }
.metric-num.cache { color: var(--green); }
.metric-num.refresh { color: var(--amber); }
.metric-num.err { color: var(--red); }
.metric-label { font-size: 11px; color: var(--muted); margin-top: 2px; }
.panel-sub { display: flex; justify-content: space-between; align-items: center; padding: 0 14px 8px; font-size: 12px; color: var(--muted); }
.event-list { overflow-y: auto; border-top: 1px solid var(--line); padding: 6px 12px 12px; min-height: 80px; max-height: 32vh; }
.event-row { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px dashed #eef1f5; font-size: 12px; }
.event-time { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.event-detail { color: #3c4756; word-break: break-all; }
</style>
