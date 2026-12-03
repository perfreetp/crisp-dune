<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { useDetailResource } from '@/composables/usePagedList'
import { formatTime, ACTION_META, roleLabel } from '@/utils/format'
import Icon from '@/components/Icon.vue'
import PerfCompare from '@/components/PerfCompare.vue'
import BundleRanking from '@/components/BundleRanking.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const router = useRouter()
const auth = useAuthStore()
const { data: stats, loading, error, load } = useDetailResource((signal) => api.overview(signal))
onMounted(load)

const kpis = computed(() => {
  const s = stats.value
  if (!s) return []
  if (auth.isCustomer) {
    return [
      { key: 'deliveryTotal', label: '我的交付单', value: s.deliveryTotal, icon: 'truck', tone: 'violet', to: '/deliveries' },
      { key: 'pendingConfirmCount', label: '待我确认', value: s.pendingConfirmCount, icon: 'clock', tone: 'info', to: '/deliveries?status=pending_confirm' },
      { key: 'confirmedCount', label: '已确认', value: s.confirmedCount, icon: 'confirm', tone: 'green', to: '/deliveries?status=confirmed' },
      { key: 'ingredientTotal', label: '平台原料库', value: s.ingredientTotal, icon: 'leaf', tone: 'amber', to: '/' },
    ]
  }
  if (auth.isQc) {
    return [
      { key: 'pendingQcCount', label: '待审核配方', value: s.pendingQcCount, icon: 'clipboard', tone: 'amber', to: '/qc' },
      { key: 'rejectedCount', label: '累计退回', value: s.rejectedCount, icon: 'reject', tone: 'rose', to: '/qc' },
      { key: 'approvedCount', label: '审核通过', value: s.approvedCount, icon: 'check', tone: 'green', to: '/formulas?status=approved' },
      { key: 'pendingConfirmCount', label: '待客户确认交付', value: s.pendingConfirmCount, icon: 'truck', tone: 'info', to: '/deliveries?status=pending_confirm' },
    ]
  }
  return [
    { key: 'formulaTotal', label: '配方单总数', value: s.formulaTotal, icon: 'flask', tone: 'green', to: '/formulas' },
    { key: 'draftCount', label: '我的草稿', value: s.draftCount, icon: 'edit', tone: 'slate', to: '/formulas?status=draft' },
    { key: 'pendingQcCount', label: '品控审核中', value: s.pendingQcCount, icon: 'clock', tone: 'amber', to: '/formulas?status=pending_qc' },
    { key: 'rejectedCount', label: '被退回待修改', value: s.rejectedCount, icon: 'reject', tone: 'rose', to: '/formulas?status=rejected' },
  ]
})

const pipeline = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { label: '研发建单', count: s.formulaTotal, icon: 'flask', to: '/formulas' },
    { label: '提交品控', count: s.pendingQcCount, icon: 'send', to: auth.isQc ? '/qc' : '/formulas?status=pending_qc' },
    { label: '审核退回', count: s.rejectedCount, icon: 'reject', to: '/formulas?status=rejected' },
    { label: '审核通过', count: s.approvedCount, icon: 'check', to: '/formulas?status=approved' },
    { label: '生成交付', count: s.deliveryTotal, icon: 'doc', to: '/deliveries' },
    { label: '客户确认', count: s.confirmedCount, icon: 'confirm', to: '/deliveries?status=confirmed' },
  ]
})

const heroCta = computed(() => {
  if (auth.isRd) return [{ label: '新建配方单', to: '/formulas/new', icon: 'plus', primary: true }]
  if (auth.isQc) return [{ label: '前往品控审核', to: '/qc', icon: 'clipboard', primary: true }]
  return [{ label: '查看我的交付单', to: '/deliveries', icon: 'truck', primary: true }]
})

function go(to) { router.push(to) }
function actionMeta(a) { return ACTION_META[a] || { label: a, color: '#64748b', icon: 'dot' } }
</script>

<template>
  <div class="page home-page">
    <!-- Hero -->
    <section class="hero card">
      <div class="hero-bg" aria-hidden="true">
        <span class="hero-blob b1" /><span class="hero-blob b2" /><span class="hero-pattern" />
      </div>
      <div class="hero-inner">
        <div class="hero-text">
          <span class="hero-eyebrow"><Icon name="leaf" :size="14" /> 食品配方研发 · 试制 · 品控 · 交付一体化</span>
          <h2>
            {{ auth.isCustomer ? `${auth.user?.name}，您的交付样品已就绪` : auth.isQc ? '品控审核工作台' : '配方试制交付工作台' }}
          </h2>
          <p>
            研发员搭建配方配比与工艺参数 → 提交品控审核（退回必须填写原因并留痕）→ 通过后自动生成交付单 → 客户在线确认。
            全链路状态变更可追溯，首屏与长列表均按性能工程标准实现。
          </p>
          <div class="hero-actions">
            <button v-for="c in heroCta" :key="c.label" class="btn btn-primary" @click="go(c.to)">
              <Icon :name="c.icon" :size="16" /> {{ c.label }}
            </button>
            <button class="btn" @click="go('/formulas')"><Icon name="flask" :size="16" /> 浏览配方库</button>
            <button class="btn btn-ghost" @click="go('/deliveries')"><Icon name="truck" :size="16" /> 交付记录</button>
          </div>
        </div>
        <div class="hero-visual" aria-hidden="true">
          <div class="hv-card hv-1"><Icon name="flask" :size="22" /><strong>240</strong><small>配方单</small></div>
          <div class="hv-card hv-2"><Icon name="clipboard" :size="22" /><strong>{{ stats?.pendingQcCount ?? '—' }}</strong><small>待审核</small></div>
          <div class="hv-card hv-3"><Icon name="truck" :size="22" /><strong>{{ stats?.pendingConfirmCount ?? '—' }}</strong><small>待客户确认</small></div>
        </div>
      </div>
    </section>

    <!-- KPI -->
    <div class="grid grid-4 kpi-grid">
      <button
        v-for="k in kpis" :key="k.key"
        class="card kpi-card" :class="`tone-${k.tone}`"
        @click="go(k.to)"
      >
        <span class="kpi-ico"><Icon :name="k.icon" :size="20" /></span>
        <span class="kpi-body">
          <span class="kpi-value metric-num">
            <span v-if="loading" class="skeleton" style="display:inline-block;width:52px;height:26px;border-radius:6px" />
            <template v-else>{{ k.value }}</template>
          </span>
          <span class="kpi-label">{{ k.label }}</span>
        </span>
        <Icon name="arrowRight" :size="16" class="kpi-arrow" />
      </button>
    </div>

    <!-- 性能对比 + 体积排行 -->
    <div class="grid grid-2 perf-bundle-grid">
      <PerfCompare />
      <BundleRanking />
    </div>

    <!-- 流程管道 + 最近动态 -->
    <div class="grid grid-2 bottom-grid">
      <section class="card card-pad">
        <div class="card-title"><span class="bar" /><Icon name="layers" :size="16" /> 交付流程管道</div>
        <div class="pipeline">
          <template v-for="(p, i) in pipeline" :key="p.label">
            <button class="pipe-node" @click="go(p.to)">
              <span class="pipe-ico"><Icon :name="p.icon" :size="18" /></span>
              <span class="pipe-count metric-num">{{ p.count }}</span>
              <span class="pipe-label">{{ p.label }}</span>
            </button>
            <span v-if="i < pipeline.length - 1" class="pipe-arrow"><Icon name="chevronRight" :size="16" /></span>
          </template>
        </div>
        <div class="notice notice-info mt-16">
          <Icon name="info" :size="17" />
          <span>切换右上角身份可体验完整链路：研发员建单/提交 → 品控退回（填写原因）/通过 → 系统生成交付单 → 客户在交付详情页只读确认（配方比例已脱敏）。</span>
        </div>
      </section>

      <section class="card card-pad">
        <div class="card-title">
          <span class="bar" style="background:var(--accent)" /><Icon name="history" :size="16" /> 最近状态动态
          <button class="btn btn-xs btn-ghost hint" style="margin-left:auto" @click="go('/deliveries')">全部交付单 <Icon name="chevronRight" :size="13" /></button>
        </div>
        <div v-if="loading" class="activity-skeleton">
          <div v-for="n in 6" :key="n" class="act-sk">
            <div class="skeleton skeleton-circle" style="width:26px;height:26px" />
            <div style="flex:1;display:flex;flex-direction:column;gap:7px">
              <div class="skeleton skeleton-line" :style="{ width: 55 + n * 5 + '%', height: 13 }" />
              <div class="skeleton skeleton-line" style="width: 35%; height: 11px" />
            </div>
          </div>
        </div>
        <div v-else-if="error" class="notice notice-warn"><Icon name="alert" :size="17" /><span>{{ error }}（请确认模拟 API 已启动：npm run dev 或 npm start）</span></div>
        <ul v-else class="activity-list">
          <li v-for="e in stats.recentEvents" :key="e.id" class="activity-item">
            <span class="act-dot" :style="{ background: actionMeta(e.action).color }">
              <Icon :name="actionMeta(e.action).icon" :size="12" />
            </span>
            <div class="act-body min-w-0">
              <div class="act-line1">
                <strong :style="{ color: actionMeta(e.action).color }">{{ actionMeta(e.action).label }}</strong>
                <span class="role-tag" :class="`role-${e.actor_role}`">{{ roleLabel(e.actor_role) }}</span>
                <span class="act-actor">{{ e.actor_name }}</span>
              </div>
              <div class="act-line2 ellipsis">
                <RouterLink v-if="e.entity_type === 'formula'" :to="`/formulas/${e.entity_id}`">配方 {{ e.entity_id }}</RouterLink>
                <RouterLink v-else :to="`/deliveries/${e.entity_id}`">交付单 {{ e.entity_id }}</RouterLink>
                <span v-if="e.reason"> · {{ e.reason }}</span>
              </div>
            </div>
            <span class="act-time mono">{{ formatTime(e.created_at) }}</span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home-page { display: flex; flex-direction: column; gap: 16px; }

/* Hero */
.hero { position: relative; overflow: hidden; padding: 0; }
.hero-bg { position: absolute; inset: 0; pointer-events: none; }
.hero-blob { position: absolute; border-radius: 50%; filter: blur(2px); opacity: .5; }
.hero-blob.b1 { width: 320px; height: 320px; right: -80px; top: -140px; background: radial-gradient(circle, rgba(23,163,127,.28), transparent 70%); }
.hero-blob.b2 { width: 260px; height: 260px; right: 180px; bottom: -160px; background: radial-gradient(circle, rgba(217,119,6,.2), transparent 70%); }
.hero-pattern {
  position: absolute; inset: 0; opacity: .5;
  background-image: radial-gradient(rgba(14,122,95,.10) 1.2px, transparent 1.2px);
  background-size: 22px 22px;
  mask-image: linear-gradient(90deg, transparent 40%, #000 100%);
}
.hero-inner { position: relative; display: flex; align-items: center; gap: 28px; padding: 30px 32px; }
.hero-text { flex: 1; min-width: 0; }
.hero-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--primary-deep); background: var(--primary-soft); padding: 5px 12px; border-radius: 999px; margin-bottom: 14px; }
.hero-text h2 { font-size: 27px; letter-spacing: .3px; margin-bottom: 10px; }
.hero-text p { color: var(--ink-2); font-size: 13.5px; max-width: 640px; line-height: 1.8; }
.hero-actions { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
.hero-visual { display: flex; gap: 12px; flex: none; }
.hv-card {
  width: 104px; padding: 16px 12px; border-radius: 14px; background: rgba(255,255,255,.82); border: 1px solid var(--line);
  box-shadow: var(--shadow); display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--primary);
  animation: floaty 5s ease-in-out infinite;
}
.hv-card strong { font-size: 24px; color: var(--ink); font-family: var(--mono); }
.hv-card small { font-size: 11.5px; color: var(--ink-3); }
.hv-card.hv-2 { animation-delay: .8s; color: var(--accent); }
.hv-card.hv-3 { animation-delay: 1.6s; color: var(--info); }
@keyframes floaty { 50% { transform: translateY(-7px); } }
@media (max-width: 980px) { .hero-visual { display: none; } .hero-inner { padding: 24px 22px; } .hero-text h2 { font-size: 22px; } }

/* KPI */
.kpi-grid { gap: 14px; }
.kpi-card { display: flex; align-items: center; gap: 14px; padding: 18px 20px; text-align: left; cursor: pointer; transition: transform .15s, box-shadow .15s, border-color .15s; width: 100%; font-family: inherit; }
.kpi-card:hover { transform: translateY(-2px); box-shadow: var(--shadow); border-color: var(--line-strong); }
.kpi-ico { width: 46px; height: 46px; border-radius: 13px; display: grid; place-items: center; flex: none; }
.tone-green .kpi-ico { background: var(--primary-soft); color: var(--primary-deep); }
.tone-amber .kpi-ico { background: var(--warn-soft); color: var(--warn); }
.tone-rose .kpi-ico { background: var(--danger-soft); color: var(--danger); }
.tone-info .kpi-ico { background: var(--info-soft); color: var(--info); }
.tone-violet .kpi-ico { background: var(--violet-soft); color: var(--violet); }
.tone-slate .kpi-ico { background: var(--bg-soft); color: var(--ink-2); }
.kpi-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.kpi-value { font-size: 26px; line-height: 1.15; }
.kpi-label { font-size: 12.5px; color: var(--ink-2); font-weight: 600; margin-top: 2px; }
.kpi-arrow { color: var(--ink-3); flex: none; transition: transform .15s; }
.kpi-card:hover .kpi-arrow { transform: translateX(3px); color: var(--primary); }

.perf-bundle-grid { align-items: start; }
.perf-bundle-grid > * { min-width: 0; }
@media (max-width: 1180px) { .perf-bundle-grid { grid-template-columns: minmax(0,1fr); } }

.bottom-grid { align-items: start; }

/* Pipeline */
.pipeline { display: flex; align-items: stretch; gap: 2px; flex-wrap: wrap; }
.pipe-node {
  flex: 1; min-width: 86px; border: 1px solid var(--line); background: var(--surface-2); border-radius: 12px;
  padding: 12px 8px; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 5px; transition: all .15s;
}
.pipe-node:hover { border-color: var(--primary); background: var(--primary-soft); transform: translateY(-2px); }
.pipe-ico { width: 34px; height: 34px; border-radius: 10px; background: var(--surface); border: 1px solid var(--line); display: grid; place-items: center; color: var(--primary); }
.pipe-count { font-size: 19px; color: var(--ink); }
.pipe-label { font-size: 11.5px; font-weight: 600; color: var(--ink-2); text-align: center; }
.pipe-arrow { display: grid; place-items: center; color: var(--ink-3); flex: none; align-self: center; }
@media (max-width: 640px) { .pipe-arrow { display: none; } .pipe-node { min-width: calc(33% - 6px); } }

/* Activity */
.activity-list { list-style: none; margin: 0; padding: 0; max-height: 430px; overflow-y: auto; }
.activity-item { display: flex; gap: 12px; align-items: flex-start; padding: 10px 4px; border-bottom: 1px solid var(--line); }
.activity-item:last-child { border-bottom: none; }
.act-dot { width: 26px; height: 26px; border-radius: 50%; color: #fff; display: grid; place-items: center; flex: none; margin-top: 2px; }
.act-body { flex: 1; min-width: 0; }
.act-line1 { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.act-line1 strong { font-size: 13px; }
.act-actor { font-size: 12px; color: var(--ink-2); font-weight: 600; }
.act-line2 { font-size: 12px; color: var(--ink-3); margin-top: 3px; }
.act-line2 a { color: var(--primary); font-weight: 600; }
.act-time { font-size: 11px; color: var(--ink-3); flex: none; margin-top: 3px; }
.act-sk { display: flex; gap: 12px; padding: 11px 4px; }
</style>
