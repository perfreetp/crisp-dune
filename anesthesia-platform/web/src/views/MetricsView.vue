<template>
  <div>
    <h2 class="page-title">请求面板（请求层可观测性）</h2>
    <p class="page-sub">实时展示统一请求层的排队、800ms 合并、版本化缓存命中与 token 刷新行为</p>

    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-num" :class="{ active: metrics.inFlight }">{{ metrics.inFlight }}</div>
        <div class="stat-label">在途请求</div>
      </div>
      <div class="stat-card">
        <div class="stat-num warn" :class="{ active: metrics.queued }">{{ metrics.queued }}</div>
        <div class="stat-label">刷新排队（等待重放）</div>
      </div>
      <div class="stat-card">
        <div class="stat-num purple">{{ metrics.merged }}</div>
        <div class="stat-label">800ms 同参合并</div>
      </div>
      <div class="stat-card">
        <div class="stat-num green">{{ metrics.cacheHits }}</div>
        <div class="stat-label">缓存命中</div>
      </div>
      <div class="stat-card">
        <div class="stat-num amber">{{ metrics.refreshed }}</div>
        <div class="stat-label">Token 刷新（单飞）</div>
      </div>
      <div class="stat-card">
        <div class="stat-num red">{{ metrics.relayed401 }}</div>
        <div class="stat-label">401 中转进队列</div>
      </div>
      <div class="stat-card">
        <div class="stat-num">{{ metrics.totalRequests }}</div>
        <div class="stat-label">累计触发 request()</div>
      </div>
    </div>

    <div class="card mt16">
      <h3 style="margin-top:0">演示触发器</h3>
      <div class="trigger-grid">
        <div class="trigger-item">
          <strong>① 合并</strong>
          <p class="muted">同一接口同一参数，800ms 内连发 5 次 → 实际只发 1 个网络请求，合并计数 +4</p>
          <button class="btn primary" :disabled="busy.merge" @click="demoMerge">
            {{ busy.merge ? '触发中…' : '连发 5 个相同请求' }}
          </button>
        </div>
        <div class="trigger-item">
          <strong>② 缓存</strong>
          <p class="muted">字典 bundle 走版本化缓存：第 1 次进网络，之后命中缓存；点"抬版本"后旧 key 失效</p>
          <div class="flex">
            <button class="btn" :disabled="busy.cache" @click="demoCache">连续加载字典 3 次</button>
            <button class="btn" @click="demoBump">模拟后端抬版本并重拉</button>
          </div>
        </div>
        <div class="trigger-item">
          <strong>③ 刷新排队</strong>
          <p class="muted">access token 有效期仅 60 秒。过期瞬间连发 5 个请求 → 全部排队，单次刷新后按原顺序重放，不弹登录框</p>
          <button class="btn primary" :disabled="busy.queue" @click="demoQueue">
            {{ busy.queue ? '排队重放中…' : '模拟 token 过期并发 5 请求' }}
          </button>
          <p class="muted" style="font-size:12px">也可等待 {{ tokenCountdown }}s 后自然过期，再点任意业务操作观察</p>
        </div>
      </div>
    </div>

    <div class="card mt16">
      <div class="flex-between">
        <h3 style="margin:0">实时事件流（最近 60 条）</h3>
        <button class="btn small" @click="metrics.reset()">清零计数与事件</button>
      </div>
      <table class="mt8">
        <thead><tr><th style="width:120px">时间</th><th style="width:90px">类型</th><th>详情</th></tr></thead>
        <tbody>
          <tr v-for="ev in metrics.recentEvents" :key="ev.id">
            <td class="mono">{{ ev.time }}</td>
            <td><span class="tag" :class="eventClass(ev.type)">{{ eventLabel(ev.type) }}</span></td>
            <td>{{ ev.detail }}</td>
          </tr>
          <tr v-if="!metrics.recentEvents.length"><td colspan="3" class="empty">暂无事件</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useMetricsStore } from '@/stores/metrics';
import { useDictStore } from '@/stores/dict';
import { patientApi, authApi } from '@/api';

const metrics = useMetricsStore();
const dict = useDictStore();
const busy = reactive({ merge: false, cache: false, queue: false });
const tokenCountdown = ref(60);
let countdownTimer: ReturnType<typeof setInterval> | null = null;

const LABELS: Record<string, string> = { request: '请求', merge: '合并', 'cache-hit': '缓存命中', queue: '排队', refresh: '刷新' };
function eventLabel(t: string) { return LABELS[t] || t; }
function eventClass(t: string) {
  return { merge: 'purple', 'cache-hit': 'green', queue: 'amber', refresh: 'blue', request: 'gray' }[t] || 'gray';
}

async function demoMerge() {
  busy.merge = true;
  try {
    // 完全相同的参数，for 循环同步连发 -> 全部命中同一个在途 Promise
    await Promise.all(Array.from({ length: 5 }, () => patientApi.list()));
  } finally {
    busy.merge = false;
  }
}

async function demoCache() {
  busy.cache = true;
  try {
    // 直接走请求层三次：首次回源写缓存，后两次命中版本化缓存
    const { dictApi } = await import('@/api');
    for (let i = 0; i < 3; i++) await dictApi.bundle();
  } finally {
    busy.cache = false;
  }
}

async function demoBump() {
  await dict.bumpRemoteVersion();
  const { dictApi } = await import('@/api');
  await dictApi.bundle(); // 版本号变化 -> 旧 key 未命中 -> 网络回源并写新 key
  await dict.ensure(true);
}

async function demoQueue() {
  busy.queue = true;
  try {
    // 并发 5 个需鉴权请求；若 token 已过期，它们会同时收到 401 并进入同一刷新队列
    await Promise.all([
      authApi.me(),
      patientApi.list(),
      patientApi.list(),
      patientApi.list('张'),
      authApi.me(),
    ]);
  } catch {
    /* 刷新失败会走全局会话失效弹窗，不在此抛出 */
  } finally {
    busy.queue = false;
  }
}

onMounted(() => {
  countdownTimer = setInterval(() => {
    tokenCountdown.value = tokenCountdown.value > 0 ? tokenCountdown.value - 1 : 60;
  }, 1000);
});
onBeforeUnmount(() => { if (countdownTimer) clearInterval(countdownTimer); });
</script>

<style scoped>
.stat-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 12px; }
.stat-card { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 18px 10px; text-align: center; box-shadow: var(--shadow); }
.stat-num { font-size: 30px; font-weight: 800; }
.stat-num.active { color: var(--primary); }
.stat-num.warn { color: var(--amber); }
.stat-num.purple { color: var(--purple); }
.stat-num.green { color: var(--green); }
.stat-num.red { color: var(--red); }
.stat-num.amber { color: var(--amber); }
.stat-label { font-size: 12px; color: var(--muted); margin-top: 6px; }
.trigger-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.trigger-item { border: 1px solid var(--line); border-radius: 12px; padding: 16px; background: #fafbfd; }
.trigger-item p { font-size: 12.5px; line-height: 1.7; min-height: 60px; }
.mono { font-variant-numeric: tabular-nums; }
</style>
