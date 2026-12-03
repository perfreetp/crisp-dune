<script setup>
// 交付单详情 —— 路由级独立懒加载 chunk（进入 /deliveries/:id 时才下载本模块）
// 客户身份：只读确认页，服务端已脱敏内部配方比例/工艺；员工身份：可见完整内部信息与合并轨迹
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, thumbUrl } from '@/api/http'
import { useDetailResource } from '@/composables/usePagedList'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatDateTime } from '@/utils/format'
import Icon from '@/components/Icon.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import Timeline from '@/components/Timeline.vue'
import LazyImage from '@/components/LazyImage.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const { data: payload, loading, error, load } = useDetailResource((signal) => api.delivery(route.params.id, signal))
watch(() => route.params.id, () => load(), { immediate: true })

const confirmNote = ref('')
const confirming = ref(false)

const d = computed(() => payload.value?.delivery)
const formula = computed(() => payload.value?.formula)
const timeline = computed(() => payload.value?.timeline || [])

const ratioSegments = computed(() => (formula.value?.ingredients || [])
  .filter((i) => i.ratio != null)
  .map((i) => ({ name: i.name, ratio: i.ratio, color: i.color || '#94a3b8' })))
const ratioSum = computed(() => ratioSegments.value.reduce((s, i) => s + i.ratio, 0))

async function confirm() {
  confirming.value = true
  try {
    await api.confirmDelivery(d.value.id, { note: confirmNote.value.trim() })
    toast.success('交付单已确认，状态轨迹已记录')
    confirmNote.value = ''
    await load()
  } catch (e) {
    toast.error(e.message || '确认失败')
  } finally {
    confirming.value = false
  }
}
</script>

<template>
  <div class="page dd-page">
    <!-- 骨架 -->
    <template v-if="loading">
      <div class="skeleton" style="height: 168px; border-radius: 18px" />
      <div class="grid grid-2 mt-16" style="grid-template-columns: 1.6fr 1fr">
        <div class="card card-pad">
          <div class="skeleton skeleton-line" style="width: 36%; height: 18px; margin-bottom: 16px" />
          <div v-for="n in 4" :key="n" class="skeleton skeleton-line mb-12" :style="{ width: 92 - n * 12 + '%', height: 13 }" />
        </div>
        <div class="card card-pad">
          <div class="skeleton skeleton-line" style="width: 50%; height: 16px; margin-bottom: 14px" />
          <div v-for="n in 4" :key="'r' + n" class="skeleton skeleton-line mb-12" style="width: 80%; height: 12px" />
        </div>
      </div>
    </template>

    <template v-else-if="error">
      <div class="card card-pad empty-state">
        <Icon name="lock" :size="48" class="empty-ico" />
        <h4>交付单无法加载</h4>
        <p>{{ error }}</p>
        <div class="flex gap-12" style="justify-content:center; margin-top:16px">
          <button class="btn" @click="router.push('/deliveries')"><Icon name="arrowLeft" :size="15" /> 返回交付记录</button>
          <button class="btn btn-primary" @click="load"><Icon name="refresh" :size="15" /> 重试</button>
        </div>
      </div>
    </template>

    <template v-else-if="d">
      <!-- 头部单据 -->
      <div class="dd-head card">
        <button class="btn btn-sm btn-ghost back-btn" @click="router.push('/deliveries')"><Icon name="arrowLeft" :size="15" /> 交付记录</button>
        <div class="dd-head-main min-w-0">
          <div class="dd-line1">
            <span class="mono dd-code">{{ d.code }}</span>
            <StatusBadge :status="d.status" kind="delivery" />
            <span class="lazy-chunk-tag"><Icon name="layers" :size="12" /> 路由懒加载 chunk</span>
          </div>
          <h2 class="dd-title">{{ d.formula_name }}</h2>
          <p class="dd-sub">配方编号 <span class="mono">{{ d.formula_code }}</span> · {{ d.category }} · 试制批次 <span class="mono">{{ d.trial_batch }}</span></p>
        </div>
        <div class="dd-head-thumb">
          <LazyImage :src="thumbUrl('formula', d.formula_id)" :alt="d.formula_name" ratio="1 / 1" radius="16px" style="width:96px;height:96px" />
        </div>
      </div>

      <!-- 客户只读确认页 -->
      <template v-if="auth.isCustomer">
        <div class="notice notice-info">
          <Icon name="lock" :size="18" />
          <span><strong>客户确认页（只读）</strong>：本页仅展示交付样品、质量指标与单据信息；内部配方比例、原料用量与工艺参数已按研发保密要求隐藏。</span>
        </div>

        <div class="dd-grid">
          <div class="dd-col-main">
            <!-- 交付清单 -->
            <section class="card card-pad delivery-sheet">
              <div class="sheet-head">
                <div>
                  <h3>配方试制交付单</h3>
                  <p>DELIVERY NOTE · {{ d.code }}</p>
                </div>
                <span class="sheet-stamp" :class="d.status">{{ d.status === 'confirmed' ? '已确认' : '待确认' }}</span>
              </div>

              <dl class="sheet-grid">
                <div><dt>客户单位</dt><dd>{{ d.customer_org }}</dd></div>
                <div><dt>对接人</dt><dd>{{ d.contact }}</dd></div>
                <div><dt>产品规格</dt><dd>{{ d.spec }}</dd></div>
                <div><dt>样品数量</dt><dd>{{ d.sample_count }}</dd></div>
                <div><dt>出具时间</dt><dd>{{ formatDateTime(d.issued_at || d.created_at) }}</dd></div>
                <div><dt>交付状态</dt><dd><StatusBadge :status="d.status" kind="delivery" /></dd></div>
              </dl>

              <h4 class="sheet-section-title"><Icon name="gauge" :size="16" /> 质量检测指标（中试样品）</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>检测项</th><th>实测值</th><th>交付标准</th><th>结论</th></tr></thead>
                  <tbody>
                    <tr v-for="q in d.quality" :key="q.name">
                      <td>{{ q.name }}</td>
                      <td class="mono"><b>{{ q.value }}</b></td>
                      <td class="muted">{{ q.standard }}</td>
                      <td><span class="badge badge-approved"><span class="dot" />合格</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p class="quality-summary"><Icon name="check" :size="15" /> {{ d.quality_summary }}</p>

              <!-- 确认操作 / 确认结果 -->
              <div v-if="d.status === 'pending_confirm'" class="confirm-panel">
                <h4><Icon name="confirm" :size="17" /> 客户确认</h4>
                <p class="text-sm ink-2">请核对样品外观、风味与交付资料。确认后将记录确认人、时间与备注，并写入状态轨迹。</p>
                <textarea v-model="confirmNote" class="textarea mt-12" rows="3" placeholder="确认备注（可选）：如“样品符合预期，同意批量试产…”"></textarea>
                <div class="confirm-actions">
                  <button class="btn btn-primary btn-lg" :disabled="confirming" @click="confirm">
                    <span v-if="confirming" class="spinner" />
                    <Icon v-else name="confirm" :size="17" />
                    {{ confirming ? '提交确认中…' : '确认收到并同意交付' }}
                  </button>
                </div>
              </div>

              <div v-else class="confirmed-record">
                <div class="cr-head"><Icon name="confirm" :size="18" /> 客户已确认交付</div>
                <dl class="sheet-grid">
                  <div><dt>确认人</dt><dd>{{ d.confirmer_name }}</dd></div>
                  <div><dt>确认时间</dt><dd class="mono">{{ formatDateTime(d.confirmed_at) }}</dd></div>
                  <div class="full"><dt>确认备注</dt><dd>{{ d.confirm_note || '—' }}</dd></div>
                </dl>
              </div>
            </section>

            <!-- 轨迹 -->
            <section class="card card-pad">
              <div class="card-title"><span class="bar" style="background:var(--accent)" /><Icon name="history" :size="16" /> 交付状态变更轨迹</div>
              <Timeline :events="timeline" />
            </section>
          </div>

          <aside class="dd-col-side">
            <section class="card card-pad">
              <div class="card-title"><span class="bar" /><Icon name="flask" :size="16" /> 产品信息（客户版）</div>
              <div class="product-cover">
                <LazyImage :src="thumbUrl('formula', d.formula_id)" :alt="d.formula_name" ratio="16 / 10" radius="12px" />
              </div>
              <dl class="info-list mt-12">
                <div><dt>产品名称</dt><dd>{{ d.formula_name }}</dd></div>
                <div><dt>产品品类</dt><dd>{{ d.category }}</dd></div>
                <div><dt>规格</dt><dd>{{ d.spec }}</dd></div>
                <div><dt>试制批次</dt><dd class="mono">{{ d.trial_batch }}</dd></div>
              </dl>
              <div class="notice notice-info mt-12"><Icon name="lock" :size="15" /><span class="text-xs">配方比例与工艺参数属于研发机密，不在客户确认页展示。</span></div>
            </section>
          </aside>
        </div>
      </template>

      <!-- 员工（研发/品控）内部视图 -->
      <template v-else>
        <div class="dd-grid">
          <div class="dd-col-main">
            <section class="card card-pad">
              <div class="card-title">
                <span class="bar" /><Icon name="doc" :size="16" /> 交付单信息
                <RouterLink :to="`/formulas/${d.formula_id}`" class="btn btn-xs hint-link">
                  查看配方单 <Icon name="chevronRight" :size="13" />
                </RouterLink>
              </div>
              <dl class="sheet-grid">
                <div><dt>客户单位</dt><dd>{{ d.customer_org }}</dd></div>
                <div><dt>对接人</dt><dd>{{ d.contact }}</dd></div>
                <div><dt>产品规格</dt><dd>{{ d.spec }}</dd></div>
                <div><dt>样品数量</dt><dd>{{ d.sample_count }}</dd></div>
                <div><dt>出具时间</dt><dd>{{ formatDateTime(d.issued_at || d.created_at) }}</dd></div>
                <div><dt>客户确认</dt><dd>{{ d.confirmed_at ? `${d.confirmer_name} · ${formatDateTime(d.confirmed_at)}` : '等待客户确认' }}</dd></div>
                <div class="full"><dt>质量结论</dt><dd>{{ d.quality_summary }}</dd></div>
                <div v-if="d.confirm_note" class="full"><dt>客户备注</dt><dd>{{ d.confirm_note }}</dd></div>
              </dl>

              <h4 class="sheet-section-title mt-16"><Icon name="gauge" :size="16" /> 质量检测指标</h4>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>检测项</th><th>实测值</th><th>标准</th></tr></thead>
                  <tbody>
                    <tr v-for="q in d.quality" :key="q.name">
                      <td>{{ q.name }}</td><td class="mono"><b>{{ q.value }}</b></td><td class="muted">{{ q.standard }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <!-- 内部配方快照 -->
            <section v-if="formula && !formula.confidential" class="card card-pad mt-16">
              <div class="card-title"><span class="bar" style="background:var(--primary)" /><Icon name="leaf" :size="16" /> 配方配比快照（内部）<span class="hint">合计 {{ ratioSum.toFixed(1) }}%</span></div>
              <div class="ratio-bar">
                <span v-for="s in ratioSegments" :key="s.name" :style="{ width: s.ratio + '%', background: s.color }" :title="`${s.name} ${s.ratio}%`" />
              </div>
              <div class="table-wrap mt-12">
                <table class="data-table">
                  <thead><tr><th>原料</th><th class="text-right">配比</th><th class="text-right">用量/批</th></tr></thead>
                  <tbody>
                    <tr v-for="(ing, i) in formula.ingredients" :key="i">
                      <td><span class="ing-chip"><i :style="{ background: ing.color }" />{{ ing.name }}</span></td>
                      <td class="text-right mono"><b>{{ ing.ratio }}%</b></td>
                      <td class="text-right mono">{{ ing.amount_g?.toLocaleString() }} g</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <details class="steps-details mt-12">
                <summary><Icon name="gauge" :size="15" /> 工艺参数（{{ formula.steps.length }} 道工序）</summary>
                <div class="steps-mini">
                  <div v-for="(s, i) in formula.steps" :key="i" class="step-mini">
                    <span class="step-no-sm">{{ i + 1 }}</span>
                    <div><strong>{{ s.name }}</strong> <span class="muted text-xs">{{ [s.temperature, s.duration, s.speed, s.pressure].filter(Boolean).join(' · ') }}</span>
                    <p class="text-xs ink-2">{{ s.method }}</p></div>
                  </div>
                </div>
              </details>
            </section>

            <section class="card card-pad mt-16">
              <div class="card-title"><span class="bar" style="background:var(--accent)" /><Icon name="history" :size="16" /> 状态变更轨迹（配方审核 + 交付全链路）</div>
              <Timeline :events="timeline" />
            </section>
          </div>

          <aside class="dd-col-side">
            <section class="card card-pad">
              <div class="card-title"><span class="bar" /><Icon name="users" :size="16" /> 客户信息</div>
              <div class="cust-card">
                <span class="cust-avatar">{{ d.customer_name.slice(0, 1) }}</span>
                <div><strong>{{ d.customer_name }}</strong><small>{{ d.customer_org }}</small><small>{{ d.contact }}</small></div>
              </div>
              <div class="notice notice-warn mt-12">
                <Icon name="info" :size="15" />
                <span class="text-xs">需要客户确认？切换右上角身份为「{{ d.customer_name }} · {{ d.customer_org }}」后打开本单即可只读确认。</span>
              </div>
            </section>
          </aside>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.dd-page { display: flex; flex-direction: column; gap: 14px; }
.dd-head { display: flex; gap: 20px; align-items: center; padding: 20px 22px; flex-wrap: wrap; }
.back-btn { flex: none; }
.dd-head-main { flex: 1; min-width: 260px; }
.dd-line1 { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.dd-code { font-size: 13.5px; font-weight: 800; color: var(--info); background: var(--info-soft); padding: 3px 10px; border-radius: 7px; }
.lazy-chunk-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: var(--violet); background: var(--violet-soft); padding: 3px 9px; border-radius: 999px; }
.dd-title { font-size: 23px; margin: 8px 0 5px; }
.dd-sub { font-size: 12.5px; color: var(--ink-3); }
.dd-head-thumb { flex: none; }

.dd-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 16px; align-items: start; }
@media (max-width: 1080px) { .dd-grid { grid-template-columns: minmax(0,1fr); } }

/* 客户确认单 */
.delivery-sheet { position: relative; }
.sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding-bottom: 16px; border-bottom: 2px solid var(--ink); margin-bottom: 16px; }
.sheet-head h3 { font-size: 19px; letter-spacing: 2px; }
.sheet-head p { font-size: 11px; color: var(--ink-3); letter-spacing: 2px; margin-top: 3px; font-family: var(--mono); }
.sheet-stamp {
  border: 2.5px solid var(--accent); color: var(--accent); font-weight: 800; font-size: 15px;
  padding: 6px 16px; border-radius: 10px; transform: rotate(-8deg); letter-spacing: 4px; opacity: .9;
}
.sheet-stamp.confirmed { border-color: var(--primary); color: var(--primary); }
.sheet-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 0 24px; margin: 0; }
.sheet-grid > div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.sheet-grid > div.full { grid-column: 1 / -1; flex-direction: column; gap: 4px; }
.sheet-grid dt { color: var(--ink-3); flex: none; }
.sheet-grid dd { margin: 0; font-weight: 600; text-align: right; min-width: 0; }
.sheet-grid > div.full dd { text-align: left; line-height: 1.7; }
.sheet-section-title { display: flex; align-items: center; gap: 7px; font-size: 14.5px; margin: 20px 0 10px; }
.quality-summary { display: flex; gap: 8px; align-items: flex-start; margin-top: 12px; font-size: 13px; color: var(--primary-deep); background: var(--success-soft); padding: 11px 14px; border-radius: 10px; line-height: 1.7; }
.quality-summary .icon-svg { margin-top: 2px; flex: none; }

.confirm-panel { margin-top: 20px; border: 1.5px solid var(--primary); border-radius: 14px; padding: 18px; background: linear-gradient(160deg, #f2faf7, #fff); }
.confirm-panel h4 { display: flex; align-items: center; gap: 8px; color: var(--primary-deep); font-size: 15px; }
.confirm-actions { margin-top: 14px; display: flex; justify-content: flex-end; }
.btn-lg { height: 42px; padding: 0 22px; font-size: 14.5px; }
.confirmed-record { margin-top: 20px; border: 1px solid #bfe3cb; background: var(--success-soft); border-radius: 14px; padding: 18px; }
.cr-head { display: flex; align-items: center; gap: 8px; font-weight: 800; color: var(--success); font-size: 15px; margin-bottom: 10px; }

.info-list { margin: 0; display: flex; flex-direction: column; }
.info-list > div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.info-list > div:last-child { border-bottom: none; }
.info-list dt { color: var(--ink-3); flex: none; }
.info-list dd { margin: 0; text-align: right; font-weight: 600; min-width: 0; }
.product-cover { border-radius: 12px; overflow: hidden; }
.cust-card { display: flex; gap: 12px; align-items: center; }
.cust-avatar { width: 46px; height: 46px; border-radius: 50%; background: linear-gradient(135deg, #7c3aed, #a78bfa); color: #fff; display: grid; place-items: center; font-size: 19px; font-weight: 800; flex: none; }
.cust-card > div { display: flex; flex-direction: column; min-width: 0; }
.cust-card strong { font-size: 14.5px; }
.cust-card small { font-size: 11.5px; color: var(--ink-3); }

.ratio-bar { display: flex; height: 20px; border-radius: 8px; overflow: hidden; background: var(--bg-soft); }
.ratio-bar span { display: block; height: 100%; min-width: 2px; box-shadow: inset 0 0 0 1px rgba(32, 41, 31, 0.10); }
.ing-chip { display: inline-flex; align-items: center; gap: 7px; }
.ing-chip i { width: 10px; height: 10px; border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(32,41,31,.18); }
.steps-details { border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; }
.steps-details summary { cursor: pointer; font-size: 13px; font-weight: 700; color: var(--ink-2); display: flex; align-items: center; gap: 7px; }
.steps-mini { margin-top: 12px; display: flex; flex-direction: column; gap: 10px; }
.step-mini { display: flex; gap: 10px; }
.step-no-sm { width: 22px; height: 22px; border-radius: 7px; background: var(--primary-soft); color: var(--primary-deep); font-family: var(--mono); font-size: 11.5px; font-weight: 800; display: grid; place-items: center; flex: none; }
.step-mini p { margin-top: 2px; line-height: 1.6; }
.hint-link { margin-left: auto; }
</style>
