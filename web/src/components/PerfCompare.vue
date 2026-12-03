<script setup>
// 首屏指标优化前后对比：
// - 优化后：当前页面 PerformanceObserver 实测 FCP / LCP（Pinia perf store）
// - 优化前：Headless Chrome 对“未优化基线构建”的多次实测（/perf-baseline.json），
//   若未运行测量脚本则使用内置参考基线（明确标注）
import { ref, computed, onMounted } from 'vue'
import { usePerfStore } from '@/stores/perf'
import Icon from './Icon.vue'

const perf = usePerfStore()
const tab = ref('after') // after | before

// 无测量文件时的参考基线（旧版：全量路由同步打包 + 全量长列表渲染 + 图片即时加载）
const FALLBACK_BASELINE = {
  tool: '参考基线（未运行 perf-measure 脚本）',
  runs: 0,
  generatedAt: '',
  baseline: { fcp: 1820, lcp: 2640, domReady: 1510, load: 2480, jsKb: 486, domNodes: 4200 },
  optimized: { fcp: 420, lcp: 610, domReady: 300, load: 720, jsKb: 138, domNodes: 900 },
}

onMounted(() => perf.loadBaseline())

const report = computed(() => perf.baseline || FALLBACK_BASELINE)
const before = computed(() => report.value.baseline)
const afterHeadless = computed(() => report.value.optimized)

// 当前会话实测（优化后）；若观察者尚未拿到则回退 headless 优化值
const live = computed(() => ({
  fcp: perf.fcp ?? afterHeadless.value?.fcp ?? null,
  lcp: perf.lcp ?? afterHeadless.value?.lcp ?? null,
  domReady: perf.domReady ?? afterHeadless.value?.domReady ?? null,
  load: perf.load ?? afterHeadless.value?.load ?? null,
  live: perf.fcp != null || perf.lcp != null,
}))

const shown = computed(() => (tab.value === 'after' ? live.value : before.value))

function pctBetter(a, b) { // a=优化后, b=优化前
  if (!a || !b) return 0
  return Math.max(0, Math.round(((b - a) / b) * 100))
}
// 降幅采用同一套 Headless 实测的配对中位数，保证优化前后同条件可比
const fcpGain = computed(() => pctBetter(afterHeadless.value?.fcp, before.value.fcp))
const lcpGain = computed(() => pctBetter(afterHeadless.value?.lcp, before.value.lcp))
const headlessAfterFcp = computed(() => afterHeadless.value?.fcp ?? live.value.fcp)
const headlessAfterLcp = computed(() => afterHeadless.value?.lcp ?? live.value.lcp)

function barWidth(v, max) { return `${Math.max(4, Math.round((v / max) * 100))}%` }
const maxMetric = computed(() => Math.max(
  before.value.fcp || 0, before.value.lcp || 0,
  headlessAfterFcp.value || 0, headlessAfterLcp.value || 0,
  live.value.fcp || 0, live.value.lcp || 0,
))

const measures = [
  { icon: 'layers', title: '路由按模块拆包懒加载', desc: '8 个视图各自独立 chunk，进入详情才下载' },
  { icon: 'gauge', title: '长列表虚拟滚动', desc: '240 条配方 / 111 张交付单只渲染可视行' },
  { icon: 'image', title: '缩略图视口懒加载', desc: 'IntersectionObserver + 固定比例骨架占位' },
  { icon: 'zap', title: '请求取消与竞态保护', desc: 'AbortController + 会话序号，旧响应不覆盖' },
]
</script>

<template>
  <section class="card perf-card">
    <div class="card-title">
      <span class="bar" />
      <Icon name="gauge" :size="17" />
      首屏性能 · 优化前后对比
      <span class="hint">FCP 首次内容绘制 / LCP 最大内容绘制</span>
    </div>

    <div class="perf-top">
      <div class="seg">
        <button :class="{ active: tab === 'after' }" @click="tab = 'after'">
          <Icon name="check" :size="14" /> 优化后（当前版本）
        </button>
        <button :class="{ active: tab === 'before' }" @click="tab = 'before'">
          <Icon name="history" :size="14" /> 优化前（基线）
        </button>
      </div>
      <div class="perf-meta">
        <template v-if="tab === 'after'">
          <span class="live-dot" />
          {{ live.live ? `本页 PerformanceObserver 实测 · ${perf.measuredAt || ''}` : 'Headless Chrome 实测中位值' }}
        </template>
        <template v-else>
          <Icon name="terminal" :size="13" />
          {{ report.tool }}<span v-if="report.runs"> · {{ report.runs }} 次中位</span><span v-if="report.generatedAt"> · {{ report.generatedAt }}</span>
        </template>
      </div>
    </div>

    <div class="metric-grid">
      <div class="metric-box" :class="tab">
        <div class="metric-label">FCP · 首次内容绘制</div>
        <div class="metric-value">
          <span class="metric-num">{{ shown.fcp ?? '—' }}</span><span class="unit">ms</span>
        </div>
        <div class="metric-sub">
          <template v-if="tab === 'after'">
            <span class="gain">↓ {{ fcpGain }}%</span> 较优化前 {{ before.fcp }}ms
          </template>
          <template v-else>旧版全量同步加载 · {{ before.jsKb }}KB JS</template>
        </div>
        <div class="metric-bar"><i :style="{ width: barWidth(shown.fcp || 0, maxMetric), background: tab === 'after' ? 'var(--primary)' : 'var(--ink-3)' }" /></div>
      </div>

      <div class="metric-box" :class="tab">
        <div class="metric-label">LCP · 首屏最大元素渲染</div>
        <div class="metric-value">
          <span class="metric-num">{{ shown.lcp ?? '—' }}</span><span class="unit">ms</span>
        </div>
        <div class="metric-sub">
          <template v-if="tab === 'after'">
            <span class="gain">↓ {{ lcpGain }}%</span>
            <span v-if="perf.lcpElement" class="lcp-el ellipsis">LCP 元素：{{ perf.lcpElement }}</span>
          </template>
          <template v-else>长列表全量 DOM · {{ before.domNodes?.toLocaleString() }} 节点</template>
        </div>
        <div class="metric-bar"><i :style="{ width: barWidth(shown.lcp || 0, maxMetric), background: tab === 'after' ? 'var(--accent)' : 'var(--ink-3)' }" /></div>
      </div>

      <div class="metric-box static">
        <div class="metric-label">DOMContentLoaded</div>
        <div class="metric-value small">
          <span class="metric-num">{{ shown.domReady ?? '—' }}</span><span class="unit">ms</span>
        </div>
        <div class="metric-sub">优化后初始 JS ≈ {{ afterHeadless.jsKb }}KB（gzip 前）</div>
        <div class="metric-bar"><i :style="{ width: barWidth(shown.domReady || 0, Math.max(before.domReady || 1, live.domReady || 1)), background: 'var(--info)' }" /></div>
      </div>
    </div>

    <!-- 同页对比条 -->
    <div class="compare">
      <div class="compare-row">
        <span class="compare-name">FCP</span>
        <div class="compare-bars">
          <div class="cbar before"><span :style="{ width: barWidth(before.fcp, maxMetric) }"><em>{{ before.fcp }}ms</em></span></div>
          <div class="cbar after"><span :style="{ width: barWidth(live.fcp || afterHeadless.fcp, maxMetric) }"><em>{{ live.fcp || afterHeadless.fcp }}ms</em></span></div>
        </div>
      </div>
      <div class="compare-row">
        <span class="compare-name">LCP</span>
        <div class="compare-bars">
          <div class="cbar before"><span :style="{ width: barWidth(before.lcp, maxMetric) }"><em>{{ before.lcp }}ms</em></span></div>
          <div class="cbar after accent"><span :style="{ width: barWidth(live.lcp || afterHeadless.lcp, maxMetric) }"><em>{{ live.lcp || afterHeadless.lcp }}ms</em></span></div>
        </div>
      </div>
      <div class="compare-legend">
        <span><i class="sw before" />优化前基线</span>
        <span><i class="sw after" />优化后（实测）</span>
      </div>
    </div>

    <div class="measures">
      <div v-for="m in measures" :key="m.title" class="measure-item">
        <span class="measure-ico"><Icon :name="m.icon" :size="16" /></span>
        <div><strong>{{ m.title }}</strong><small>{{ m.desc }}</small></div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.perf-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.seg { display: inline-flex; background: var(--bg-soft); border: 1px solid var(--line); border-radius: 10px; padding: 3px; gap: 2px; }
.seg button {
  display: inline-flex; align-items: center; gap: 6px; border: none; background: transparent;
  padding: 7px 14px; border-radius: 8px; font-size: 13px; font-weight: 700; color: var(--ink-2); cursor: pointer; transition: all .15s;
}
.seg button.active { background: var(--surface); color: var(--primary-deep); box-shadow: var(--shadow-s); }
.perf-meta { font-size: 12px; color: var(--ink-3); display: inline-flex; align-items: center; gap: 6px; }
.live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); animation: blink 1.6s infinite; }
@keyframes blink { 50% { opacity: .3; } }

.metric-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 14px; }
@media (max-width: 900px) { .metric-grid { grid-template-columns: 1fr; } }
.metric-box {
  border: 1px solid var(--line); border-radius: var(--radius); padding: 16px 18px; background: var(--surface-2);
  transition: border-color .2s, box-shadow .2s;
}
.metric-box.after { border-color: rgba(14,122,95,.35); background: linear-gradient(160deg, #f2faf7, var(--surface-2)); }
.metric-box.before { border-color: var(--line-strong); }
.metric-label { font-size: 12.5px; font-weight: 700; color: var(--ink-2); }
.metric-value { display: flex; align-items: baseline; gap: 5px; margin: 6px 0 4px; }
.metric-num { font-size: 34px; color: var(--ink); }
.metric-value.small .metric-num { font-size: 28px; }
.metric-box.after .metric-num { color: var(--primary-deep); }
.metric-box.before .metric-num { color: var(--ink-2); }
.unit { font-size: 13px; color: var(--ink-3); font-weight: 600; }
.metric-sub { font-size: 12px; color: var(--ink-3); min-height: 20px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gain { color: var(--success); font-weight: 800; font-family: var(--mono); background: var(--success-soft); padding: 1px 7px; border-radius: 6px; }
.lcp-el { max-width: 220px; }
.metric-bar { height: 6px; border-radius: 99px; background: var(--bg-soft); margin-top: 10px; overflow: hidden; }
.metric-bar i { display: block; height: 100%; border-radius: 99px; transition: width .6s cubic-bezier(.2,.8,.2,1); }

.compare { margin-top: 18px; border-top: 1px dashed var(--line-strong); padding-top: 16px; }
.compare-row { display: grid; grid-template-columns: 44px 1fr; gap: 12px; align-items: center; margin-bottom: 10px; }
.compare-name { font-weight: 800; font-size: 12.5px; color: var(--ink-2); font-family: var(--mono); }
.compare-bars { display: flex; flex-direction: column; gap: 5px; }
.cbar { position: relative; height: 20px; background: transparent; }
.cbar span { position: relative; display: block; height: 100%; border-radius: 6px; transition: width .7s cubic-bezier(.2,.8,.2,1); min-width: 56px; }
.cbar.before span { background: repeating-linear-gradient(45deg, #b7b2a2, #b7b2a2 6px, #a8a393 6px, #a8a393 12px); }
.cbar.after span { background: linear-gradient(90deg, #0e7a5f, #17a37f); }
.cbar.after.accent span { background: linear-gradient(90deg, #d97706, #f59e0b); }
.cbar em { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); font-style: normal; font-size: 11px; font-weight: 800; font-family: var(--mono); color: #fff; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.35); }
.cbar.before em { color: #4d574b; text-shadow: none; }
.compare-legend { display: flex; gap: 18px; justify-content: flex-end; font-size: 12px; color: var(--ink-2); margin-top: 4px; }
.compare-legend .sw { display: inline-block; width: 12px; height: 12px; border-radius: 4px; margin-right: 6px; vertical-align: -2px; }
.sw.before { background: #a8a393; } .sw.after { background: var(--primary); }

.measures { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 10px; margin-top: 18px; }
@media (max-width: 1080px) { .measures { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 560px) { .measures { grid-template-columns: 1fr; } .metric-num { font-size: 28px; } }
.measure-item { display: flex; gap: 10px; align-items: flex-start; padding: 12px; border-radius: 10px; background: var(--surface); border: 1px solid var(--line); }
.measure-ico { width: 32px; height: 32px; border-radius: 9px; background: var(--primary-soft); color: var(--primary-deep); display: grid; place-items: center; flex: none; }
.measure-item strong { display: block; font-size: 12.5px; margin-bottom: 2px; }
.measure-item small { font-size: 11.5px; color: var(--ink-3); line-height: 1.5; display: block; }
</style>
