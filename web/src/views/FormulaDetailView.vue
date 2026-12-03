<script setup>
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
import ReviewDialog from '@/components/ReviewDialog.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const { data: f, loading, error, load } = useDetailResource((signal) => api.formula(route.params.id, signal))
const reviewOpen = ref(false)
const submitting = ref(false)

watch(() => route.params.id, () => load(), { immediate: true })

const latestReject = computed(() => [...(f.value?.events || [])].reverse().find((e) => e.action === 'reject'))
const ratioSum = computed(() => (f.value?.ingredients || []).reduce((s, i) => s + (Number(i.ratio) || 0), 0))

const canEdit = computed(() => auth.isRd && ['draft', 'rejected'].includes(f.value?.status))
const canSubmit = computed(() => auth.isRd && ['draft', 'rejected'].includes(f.value?.status))
const canReview = computed(() => auth.isQc && f.value?.status === 'pending_qc')

const ratioSegments = computed(() => (f.value?.ingredients || []).map((i) => ({
  name: i.name, ratio: i.ratio ?? 0, color: i.color || '#94a3b8',
})))

async function submit() {
  submitting.value = true
  try {
    await api.submitFormula(f.value.id)
    toast.success(f.value.status === 'rejected' ? '已按退回意见修订并重新提交品控' : '已提交品控审核')
    await load()
  } catch (e) { toast.error(e.message) } finally { submitting.value = false }
}

function onReviewed() { load() }
</script>

<template>
  <div class="page detail-page">
    <!-- 加载骨架 -->
    <template v-if="loading">
      <div class="skeleton" style="height: 150px; border-radius: 18px" />
      <div class="grid grid-2 mt-16" style="grid-template-columns: 2fr 1fr">
        <div class="card card-pad">
          <div class="skeleton skeleton-line" style="width: 40%; height: 20px; margin-bottom: 18px" />
          <div v-for="n in 5" :key="n" class="flex gap-12" style="margin-bottom: 14px">
            <div class="skeleton" style="width: 44px; height: 44px; border-radius: 10px" />
            <div style="flex:1; display:flex; flex-direction:column; gap:8px">
              <div class="skeleton skeleton-line" :style="{ width: 60 - n * 6 + '%', height: 13 }" />
              <div class="skeleton skeleton-line" style="width: 30%; height: 11px" />
            </div>
          </div>
        </div>
        <div class="card card-pad">
          <div class="skeleton skeleton-line" style="width: 55%; height: 16px; margin-bottom: 14px" />
          <div class="skeleton skeleton-line" style="width: 90%; height: 12px; margin-bottom: 10px" />
          <div class="skeleton skeleton-line" style="width: 75%; height: 12px" />
        </div>
      </div>
    </template>

    <template v-else-if="error">
      <div class="card card-pad empty-state">
        <Icon name="alert" :size="48" class="empty-ico" />
        <h4>配方单加载失败</h4>
        <p>{{ error }}</p>
        <button class="btn btn-primary mt-16" @click="load"><Icon name="refresh" :size="15" /> 重新加载</button>
      </div>
    </template>

    <template v-else-if="f">
      <!-- 头部 -->
      <div class="detail-head card">
        <button class="btn btn-sm btn-ghost back-btn" @click="router.back()"><Icon name="arrowLeft" :size="15" /> 返回</button>
        <div class="dh-main min-w-0">
          <div class="dh-line1">
            <span class="mono dh-code">{{ f.code }}</span>
            <StatusBadge :status="f.status" />
            <span class="badge badge-neutral">v{{ f.version }}</span>
            <span v-if="f.confidential" class="badge" style="background:var(--violet-soft);color:var(--violet)"><Icon name="lock" :size="12" /> 客户保密视图</span>
          </div>
          <h2 class="dh-title">{{ f.name }}</h2>
          <p class="dh-summary">{{ f.summary }}</p>
          <div class="dh-meta">
            <span><Icon name="folder" :size="14" /> {{ f.category }} · {{ f.product_type }}</span>
            <span><Icon name="box" :size="14" /> 规格 {{ f.spec }}</span>
            <span><Icon name="scale" :size="14" /> 批量 {{ f.batch_size_kg }} kg</span>
            <span><Icon name="user" :size="14" /> 研发 {{ f.creator_name }}</span>
            <span><Icon name="clock" :size="14" /> 创建 {{ formatDateTime(f.created_at) }}</span>
          </div>
        </div>
        <div class="dh-actions">
          <button v-if="canEdit" class="btn" @click="router.push(`/formulas/${f.id}/edit`)">
            <Icon name="edit" :size="16" /> 编辑配方
          </button>
          <button v-if="canSubmit" class="btn btn-primary" :disabled="submitting" @click="submit">
            <span v-if="submitting" class="spinner" />
            <Icon v-else name="send" :size="16" /> {{ f.status === 'rejected' ? '修改完成 · 重新提交' : '提交品控审核' }}
          </button>
          <button v-if="canReview" class="btn btn-accent" @click="reviewOpen = true">
            <Icon name="clipboard" :size="16" /> 品控审核
          </button>
          <RouterLink v-if="f.delivery" :to="`/deliveries/${f.delivery.id}`" class="btn">
            <Icon name="truck" :size="16" /> 查看交付单 {{ f.delivery.code }}
          </RouterLink>
        </div>
      </div>

      <!-- 退回原因横幅（必须显著展示原因/人/时间） -->
      <div v-if="latestReject" class="notice notice-danger reject-banner">
        <Icon name="reject" :size="20" />
        <div class="min-w-0">
          <strong>品控退回意见（{{ latestReject.actor_name }} · {{ formatDateTime(latestReject.created_at) }}）</strong>
          <p>{{ latestReject.reason }}</p>
          <p v-if="canEdit" class="mt-8">请点击「编辑配方」按意见修订，完成后重新提交，系统将保留完整轨迹。</p>
        </div>
      </div>

      <!-- 客户脱敏提示 -->
      <div v-if="f.confidential" class="notice notice-info">
        <Icon name="lock" :size="18" />
        <span>您正在以客户身份查看：内部原料配比、用量与工艺参数属于研发保密信息，已在服务端脱敏隐藏；您可在交付单详情页确认样品交付。</span>
      </div>

      <div class="detail-grid">
        <div class="detail-col-main">
          <!-- 原料配比 -->
          <section class="card card-pad">
            <div class="card-title">
              <span class="bar" /><Icon name="leaf" :size="16" /> 原料配比
              <span class="hint">{{ f.confidential ? '保密' : `合计 ${ratioSum.toFixed(1)}%` }}</span>
            </div>

            <template v-if="!f.confidential">
              <div class="ratio-bar" :title="ratioSegments.map(s => `${s.name} ${s.ratio}%`).join(' / ')">
                <span
                  v-for="seg in ratioSegments" :key="seg.name"
                  :style="{ width: seg.ratio + '%', background: seg.color }"
                  :title="`${seg.name} ${seg.ratio}%`"
                />
              </div>
              <div class="ratio-legend">
                <span v-for="seg in ratioSegments" :key="seg.name" class="rl-item">
                  <i :style="{ background: seg.color }" />{{ seg.name }} <b class="mono">{{ seg.ratio }}%</b>
                </span>
              </div>

              <div class="table-wrap mt-16">
                <table class="data-table">
                  <thead>
                    <tr><th style="width:52px">原料图</th><th>原料</th><th>类别</th><th class="text-right">配比</th><th class="text-right">用量/批</th><th>备注</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="(ing, i) in f.ingredients" :key="i">
                      <td>
                        <LazyImage
                          v-if="ing.ingredient_id"
                          :src="thumbUrl('ingredient', ing.ingredient_id)"
                          :alt="ing.name" ratio="1 / 1" radius="8px"
                          style="width:40px;height:40px"
                        />
                        <span v-else class="ing-dot" :style="{ background: ing.color }" />
                      </td>
                      <td><strong>{{ ing.name }}</strong></td>
                      <td class="muted">{{ ing.ingredient_category || '—' }}</td>
                      <td class="text-right mono"><b>{{ ing.ratio }}%</b></td>
                      <td class="text-right mono">{{ ing.amount_g?.toLocaleString() }} g</td>
                      <td class="muted">{{ ing.sort_order === 0 ? '主原料' : (ing.ratio < 3 ? '辅料' : '') }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>

            <div v-else class="masked-list">
              <div v-for="(ing, i) in f.ingredients" :key="i" class="masked-item">
                <span class="ing-dot" :style="{ background: ing.color }" />
                <span>{{ ing.name }}</span>
                <span class="masked-tag"><Icon name="lock" :size="12" /> 比例保密</span>
              </div>
            </div>
          </section>

          <!-- 工艺参数 -->
          <section class="card card-pad mt-16">
            <div class="card-title"><span class="bar" style="background:var(--info)" /><Icon name="gauge" :size="16" /> 工艺参数与工序</div>
            <template v-if="!f.confidential && f.steps.length">
              <div class="steps">
                <div v-for="(s, i) in f.steps" :key="s.id || i" class="step-card">
                  <span class="step-no">{{ String(i + 1).padStart(2, '0') }}</span>
                  <div class="step-body min-w-0">
                    <div class="step-head">
                      <strong>{{ s.name }}</strong>
                      <span class="step-params">
                        <span v-if="s.temperature"><Icon name="gauge" :size="13" /> {{ s.temperature }}</span>
                        <span v-if="s.duration"><Icon name="clock" :size="13" /> {{ s.duration }}</span>
                        <span v-if="s.speed"><Icon name="refresh" :size="13" /> {{ s.speed }}</span>
                        <span v-if="s.pressure"><Icon name="zap" :size="13" /> {{ s.pressure }}</span>
                      </span>
                    </div>
                    <p v-if="s.method" class="step-method">{{ s.method }}</p>
                  </div>
                </div>
              </div>
            </template>
            <div v-else class="notice notice-info"><Icon name="lock" :size="17" /><span>工艺参数为内部研发资料，客户视图不予展示。</span></div>
          </section>

          <!-- 状态轨迹 -->
          <section class="card card-pad mt-16">
            <div class="card-title"><span class="bar" style="background:var(--accent)" /><Icon name="history" :size="16" /> 状态变更轨迹</div>
            <Timeline :events="f.events" />
          </section>
        </div>

        <!-- 侧栏 -->
        <aside class="detail-col-side">
          <section class="card card-pad">
            <div class="card-title"><span class="bar" /><Icon name="doc" :size="16" /> 单据信息</div>
            <dl class="info-list">
              <div><dt>配方编号</dt><dd class="mono">{{ f.code }}</dd></div>
              <div><dt>当前状态</dt><dd><StatusBadge :status="f.status" /></dd></div>
              <div><dt>版本</dt><dd class="mono">v{{ f.version }}</dd></div>
              <div><dt>创建时间</dt><dd>{{ formatDateTime(f.created_at) }}</dd></div>
              <div><dt>提交时间</dt><dd>{{ formatDateTime(f.submitted_at) }}</dd></div>
              <div><dt>通过时间</dt><dd>{{ formatDateTime(f.approved_at) }}</dd></div>
              <div><dt>研发负责人</dt><dd>{{ f.creator_name }}</dd></div>
            </dl>
          </section>

          <section v-if="f.delivery" class="card card-pad mt-16 delivery-link-card">
            <div class="card-title"><span class="bar" style="background:var(--info)" /><Icon name="truck" :size="16" /> 关联交付单</div>
            <RouterLink :to="`/deliveries/${f.delivery.id}`" class="delivery-link">
              <div>
                <strong class="mono">{{ f.delivery.code }}</strong>
                <StatusBadge :status="f.delivery.status" kind="delivery" />
              </div>
              <Icon name="arrowRight" :size="18" />
            </RouterLink>
          </section>

          <section class="card card-pad mt-16">
            <div class="card-title"><span class="bar" style="background:var(--violet)" /><Icon name="eye" :size="16" /> 角色权限</div>
            <p class="text-sm ink-2" style="line-height:1.8">
              当前身份：<span class="role-tag" :class="`role-${auth.role}`">{{ auth.user?.name }} · {{ auth.role === 'rd' ? '研发员' : auth.role === 'qc' ? '品控' : '客户' }}</span><br />
              研发员可编辑草稿/退回单并提交；品控可审核（退回必填原因）；客户仅可查看脱敏信息并确认交付。
            </p>
          </section>
        </aside>
      </div>
    </template>

    <ReviewDialog :open="reviewOpen" :formula="f" @close="reviewOpen = false" @done="onReviewed" />
  </div>
</template>

<style scoped>
.detail-page { display: flex; flex-direction: column; gap: 14px; }
.detail-head { display: flex; gap: 18px; padding: 20px 22px; align-items: flex-start; flex-wrap: wrap; }
.back-btn { flex: none; margin-top: 2px; }
.dh-main { flex: 1; min-width: 280px; }
.dh-line1 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dh-code { font-size: 13px; font-weight: 800; color: var(--primary-deep); background: var(--primary-soft); padding: 3px 10px; border-radius: 7px; }
.dh-title { font-size: 23px; margin: 8px 0 6px; }
.dh-summary { color: var(--ink-2); font-size: 13.5px; line-height: 1.75; max-width: 760px; }
.dh-meta { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 12px; color: var(--ink-2); font-size: 12.5px; }
.dh-meta span { display: inline-flex; align-items: center; gap: 5px; }
.dh-meta .icon-svg { color: var(--ink-3); }
.dh-actions { display: flex; gap: 10px; flex-wrap: wrap; align-content: flex-start; }

.reject-banner { align-items: flex-start; }
.reject-banner strong { font-size: 13.5px; }
.reject-banner p { margin-top: 4px; font-size: 13px; line-height: 1.7; }

.detail-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 16px; align-items: start; }
@media (max-width: 1080px) { .detail-grid { grid-template-columns: minmax(0,1fr); } }

.ratio-bar { display: flex; height: 22px; border-radius: 8px; overflow: hidden; background: var(--bg-soft); box-shadow: inset 0 1px 3px rgba(0,0,0,.08); }
.ratio-bar span { display: block; height: 100%; transition: width .5s ease; min-width: 2px; box-shadow: inset 0 0 0 1px rgba(32, 41, 31, 0.10); }
.ratio-legend { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 12px; }
.rl-item { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-2); }
.rl-item i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; box-shadow: inset 0 0 0 1px rgba(32,41,31,.18); }
.rl-item b { color: var(--ink); }
.ing-dot { width: 40px; height: 40px; border-radius: 10px; display: inline-block; box-shadow: inset 0 -3px 6px rgba(0,0,0,.15); }

.masked-list { display: flex; flex-direction: column; gap: 8px; }
.masked-item { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); font-weight: 600; }
.masked-item .ing-dot { width: 26px; height: 26px; border-radius: 8px; }
.masked-tag { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--violet); background: var(--violet-soft); padding: 3px 9px; border-radius: 999px; }

.steps { display: flex; flex-direction: column; gap: 0; }
.step-card { display: flex; gap: 14px; padding: 14px 0; border-bottom: 1px dashed var(--line); }
.step-card:last-child { border-bottom: none; }
.step-no { font-family: var(--mono); font-weight: 800; font-size: 15px; color: #fff; background: linear-gradient(135deg, #0e7a5f, #17a37f); width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; flex: none; }
.step-body { flex: 1; min-width: 0; }
.step-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.step-head strong { font-size: 14.5px; }
.step-params { display: flex; gap: 8px; flex-wrap: wrap; }
.step-params span { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 600; color: var(--info); background: var(--info-soft); padding: 2px 8px; border-radius: 6px; }
.step-method { margin-top: 6px; font-size: 12.5px; color: var(--ink-2); line-height: 1.7; }

.info-list { margin: 0; display: flex; flex-direction: column; }
.info-list > div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.info-list > div:last-child { border-bottom: none; }
.info-list dt { color: var(--ink-3); flex: none; }
.info-list dd { margin: 0; text-align: right; font-weight: 600; min-width: 0; }
.delivery-link { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-2); color: var(--ink); transition: all .15s; }
.delivery-link:hover { border-color: var(--info); background: var(--info-soft); }
.delivery-link > div { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.delivery-link .icon-svg { color: var(--info); }
</style>
