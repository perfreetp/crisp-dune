<script setup>
// 构建产物体积分析：读取 scripts/bundle-report.mjs 生成的 /bundle-stats.json，
// 展示各路由懒加载 chunk 与公共依赖（vendor）的大小排行（原始 / gzip 切换）
import { ref, computed, onMounted } from 'vue'
import Icon from './Icon.vue'

const data = ref(null)
const loading = ref(true)
const error = ref('')
const metric = ref('gzip') // gzip | raw
const filter = ref('all')

onMounted(async () => {
  try {
    const res = await fetch('/bundle-stats.json', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    data.value = await res.json()
  } catch (e) {
    error.value = '未找到构建分析数据，请先在项目根目录执行 npm run build（会自动生成 bundle-stats.json）'
  } finally {
    loading.value = false
  }
})

const rows = computed(() => {
  if (!data.value?.chunks) return []
  const key = sizeKey.value
  let list = [...data.value.chunks]
  if (filter.value !== 'all') list = list.filter((c) => c.kind === filter.value)
  return list.sort((a, b) => (b[key] || 0) - (a[key] || 0))
})

// 切换 gzip / 原始 时对应的 JSON 字段名
const sizeKey = computed(() => (metric.value === 'gzip' ? 'gzipKb' : 'rawKb'))
const maxSize = computed(() => Math.max(1, ...rows.value.map((r) => r[sizeKey.value] || 0)))

const summary = computed(() => data.value?.summary || {})
function barPct(c) { return Math.max(3, Math.round(((c[sizeKey.value] || 0) / maxSize.value) * 100)) }
function sizeOf(c) {
  const v = c[sizeKey.value] || 0
  return v >= 1024 ? `${(v / 1024).toFixed(2)} MB` : `${v.toFixed(1)} KB`
}
const kindMeta = {
  route: { label: '路由懒加载', cls: 'k-route', icon: 'layers' },
  vendor: { label: '公共依赖', cls: 'k-vendor', icon: 'box' },
  entry: { label: '应用入口', cls: 'k-entry', icon: 'zap' },
  shared: { label: '共享模块', cls: 'k-shared', icon: 'layers' },
}
const filters = [
  { key: 'all', label: '全部' },
  { key: 'route', label: '路由 Chunk' },
  { key: 'vendor', label: '公共依赖' },
  { key: 'entry', label: '入口' },
]
</script>

<template>
  <section class="card bundle-card">
    <div class="card-title">
      <span class="bar" style="background: var(--violet)" />
      <Icon name="chart" :size="17" />
      构建产物体积排行
      <span class="hint">Vite 构建 + Rollup manifest 实测 · gzip 估算</span>
    </div>

    <div v-if="loading" class="bundle-skeleton">
      <div v-for="n in 7" :key="n" class="bsk-row">
        <div class="skeleton skeleton-circle" style="width:26px;height:26px" />
        <div style="flex:1;display:flex;flex-direction:column;gap:8px">
          <div class="skeleton skeleton-line" :style="{ width: 30 + n * 4 + '%', height: 13 }" />
          <div class="skeleton skeleton-line" :style="{ width: 60 + n * 3 + '%', height: 8 }" />
        </div>
        <div class="skeleton" style="width:70px;height:16px;border-radius:5px" />
      </div>
    </div>

    <div v-else-if="error" class="notice notice-warn">
      <Icon name="alert" :size="18" />
      <span>{{ error }}</span>
    </div>

    <template v-else-if="data">
      <div class="bundle-summary">
        <div class="bs-item">
          <span class="bs-num metric-num">{{ (summary.firstScreenGzipKb ?? 0).toFixed(1) }}<small>KB</small></span>
          <span class="bs-label">首屏初始 JS（gzip）</span>
        </div>
        <div class="bs-item">
          <span class="bs-num metric-num">{{ (summary.vendorGzipKb ?? 0).toFixed(1) }}<small>KB</small></span>
          <span class="bs-label">公共依赖 vendor</span>
        </div>
        <div class="bs-item">
          <span class="bs-num metric-num">{{ summary.routeCount ?? 0 }}<small>个</small></span>
          <span class="bs-label">路由懒加载 chunk</span>
        </div>
        <div class="bs-item">
          <span class="bs-num metric-num">{{ (summary.routeGzipKb ?? 0).toFixed(1) }}<small>KB</small></span>
          <span class="bs-label">路由 chunk 合计（按需）</span>
        </div>
      </div>

      <div class="bundle-toolbar">
        <div class="filter-chips">
          <button
            v-for="f in filters" :key="f.key"
            class="chip" :class="{ active: filter === f.key }"
            @click="filter = f.key"
          >{{ f.label }}</button>
        </div>
        <div class="metric-toggle">
          <button :class="{ active: metric === 'gzip' }" @click="metric = 'gzip'">gzip</button>
          <button :class="{ active: metric === 'raw' }" @click="metric = 'raw'">原始</button>
        </div>
      </div>

      <div class="rank-list">
        <div v-for="(c, i) in rows" :key="c.file + c.name" class="rank-row">
          <span class="rank-no" :class="{ top: i < 3 }">{{ i + 1 }}</span>
          <span class="rank-kind" :class="kindMeta[c.kind]?.cls">
            <Icon :name="kindMeta[c.kind]?.icon || 'doc'" :size="14" />
          </span>
          <div class="rank-main min-w-0">
            <div class="rank-line1">
              <strong class="ellipsis">{{ c.label || c.name }}</strong>
              <span v-if="c.kind === 'route'" class="lazy-flag">
                <Icon name="zap" :size="11" /> 进入路由才加载
              </span>
              <span v-if="c.route" class="rank-route mono">{{ c.route }}</span>
            </div>
            <div class="rank-track">
              <i :style="{ width: barPct(c) + '%', background: c.kind === 'route' ? 'linear-gradient(90deg,#7c3aed,#a78bfa)' : c.kind === 'vendor' ? 'linear-gradient(90deg,#0e7a5f,#34d399)' : 'linear-gradient(90deg,#b45309,#fbbf24)' }" />
            </div>
            <div class="rank-file mono ellipsis">{{ c.file }}</div>
          </div>
          <div class="rank-size">
            <span class="metric-num">{{ sizeOf(c) }}</span>
            <small v-if="metric === 'gzip' && c.rawKb != null">原始 {{ c.rawKb.toFixed(1) }}KB</small>
            <small v-else-if="metric === 'raw' && c.gzipKb != null">gzip {{ c.gzipKb.toFixed(1) }}KB</small>
            <small v-if="c.cssKb">CSS {{ c.cssKb.toFixed(1) }}KB</small>
          </div>
        </div>
      </div>

      <p class="bundle-foot muted text-xs">
        数据生成于 {{ data.generatedAt || '—' }}；chunk 文件名含内容哈希，构建后可在浏览器 Network 面板核对：
        只有访问对应路由时才会请求该视图 chunk。
      </p>
    </template>
  </section>
</template>

<style scoped>
.bundle-summary { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 10px; margin-bottom: 16px; }
@media (max-width: 720px) { .bundle-summary { grid-template-columns: repeat(2, 1fr); } }
.bs-item { background: var(--surface-2); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 3px; }
.bs-num { font-size: 22px; color: var(--ink); }
.bs-num small { font-size: 11px; color: var(--ink-3); margin-left: 3px; font-weight: 600; }
.bs-label { font-size: 11.5px; color: var(--ink-3); }
.bundle-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.filter-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.filter-chips .chip { height: 28px; padding: 0 12px; font-size: 12.5px; }
.metric-toggle { display: inline-flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.metric-toggle button { border: none; background: var(--surface); padding: 6px 14px; font-size: 12.5px; font-weight: 700; color: var(--ink-2); cursor: pointer; }
.metric-toggle button.active { background: var(--ink); color: #fff; }

.rank-list { display: flex; flex-direction: column; }
.rank-row { display: flex; align-items: center; gap: 12px; padding: 11px 6px; border-bottom: 1px solid var(--line); }
.rank-row:last-child { border-bottom: none; }
.rank-no { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; font-size: 12.5px; font-weight: 800; font-family: var(--mono); background: var(--bg-soft); color: var(--ink-3); flex: none; }
.rank-no.top { background: var(--primary); color: #fff; }
.rank-kind { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; flex: none; }
.k-route { background: var(--violet-soft); color: var(--violet); }
.k-vendor { background: var(--primary-soft); color: var(--primary-deep); }
.k-entry { background: var(--warn-soft); color: var(--warn); }
.k-shared { background: var(--bg-soft); color: var(--ink-2); }
.rank-main { flex: 1; min-width: 0; }
.rank-line1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rank-line1 strong { font-size: 13.5px; max-width: 260px; }
.lazy-flag { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 700; color: var(--violet); background: var(--violet-soft); padding: 1px 7px; border-radius: 999px; }
.rank-route { font-size: 10.5px; color: var(--ink-3); background: var(--bg-soft); padding: 1px 6px; border-radius: 5px; }
.rank-track { height: 7px; background: var(--bg-soft); border-radius: 99px; margin: 6px 0 3px; overflow: hidden; }
.rank-track i { display: block; height: 100%; border-radius: 99px; transition: width .6s cubic-bezier(.2,.8,.2,1); }
.rank-file { font-size: 10.5px; color: var(--ink-3); }
.rank-size { width: 96px; text-align: right; flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 1px; }
.rank-size .metric-num { font-size: 14px; }
.rank-size small { font-size: 10.5px; color: var(--ink-3); }
.bundle-foot { margin-top: 12px; line-height: 1.7; }
.bundle-skeleton { padding: 6px 0; }
.bsk-row { display: flex; align-items: center; gap: 12px; padding: 12px 6px; }
</style>
