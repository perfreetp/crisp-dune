<script setup>
// 品控审核队列：待审核 / 已处理 两个页签，服务端分页（pageSize=8）+ 模拟延迟 + 骨架卡片
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { api, thumbUrl } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { formatTime } from '@/utils/format'
import Icon from '@/components/Icon.vue'
import LazyImage from '@/components/LazyImage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import ReviewDialog from '@/components/ReviewDialog.vue'

const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const tab = ref('pending') // pending | processed
const page = ref(1)
const pageSize = 8
const items = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const reviewTarget = ref(null)
const reviewOpen = ref(false)

let controller = null
let seq = 0

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const pageNumbers = computed(() => {
  const tp = totalPages.value, cur = page.value
  const set = new Set([1, 2, tp - 1, tp, cur - 1, cur, cur + 1])
  return [...set].filter((n) => n >= 1 && n <= tp).sort((a, b) => a - b)
})

async function load() {
  if (controller) { try { controller.abort() } catch { /* */ } }
  const my = ++seq
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const status = tab.value === 'pending' ? 'pending_qc' : 'approved,rejected'
    const res = await api.formulas({ status, page: page.value, pageSize }, controller.signal)
    if (my !== seq) return
    items.value = res.items
    total.value = res.total
  } catch (e) {
    if (e.aborted || my !== seq) return
    error.value = e.message || '加载失败'
    items.value = []
  } finally {
    if (my === seq) loading.value = false
  }
}

function switchTab(t) { tab.value = t; page.value = 1; load() }
function gotoPage(p) {
  if (p < 1 || p > totalPages.value || p === page.value) return
  page.value = p
  load()
}
function openReview(item) { reviewTarget.value = item; reviewOpen.value = true }
function onReviewed() { load() }

onMounted(load)
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="page qc-page">
    <div class="page-head">
      <div>
        <h2 class="page-title"><Icon name="clipboard" :size="22" /> 品控审核队列</h2>
        <p class="page-sub">审核通过将自动生成客户交付单；退回必须填写原因，系统记录原因、时间与审核人</p>
      </div>
      <div class="page-actions">
        <button class="btn" @click="load"><Icon name="refresh" :size="15" /> 刷新</button>
      </div>
    </div>

    <div class="qc-tabs card">
      <button class="qc-tab" :class="{ active: tab === 'pending' }" @click="switchTab('pending')">
        <Icon name="clock" :size="16" /> 待审核
      </button>
      <button class="qc-tab" :class="{ active: tab === 'processed' }" @click="switchTab('processed')">
        <Icon name="history" :size="16" /> 已处理（通过 / 退回）
      </button>
      <span class="qc-total muted text-sm">共 {{ total }} 条 · 第 {{ page }} / {{ totalPages }} 页</span>
    </div>

    <!-- 骨架 -->
    <div v-if="loading" class="qc-list">
      <div v-for="n in 4" :key="n" class="qc-card card">
        <div class="skeleton" style="width:72px;height:72px;border-radius:12px" />
        <div style="flex:1;display:flex;flex-direction:column;gap:10px">
          <div class="skeleton skeleton-line" style="width: 42%; height: 17px" />
          <div class="skeleton skeleton-line" style="width: 70%; height: 12px" />
          <div class="skeleton skeleton-line" style="width: 50%; height: 12px" />
        </div>
        <div class="skeleton" style="width:120px;height:36px;border-radius:8px" />
      </div>
    </div>

    <div v-else-if="error" class="notice notice-danger">
      <Icon name="alert" :size="18" /><span>{{ error }} <button class="btn btn-xs" style="margin-left:8px" @click="load">重试</button></span>
    </div>

    <div v-else-if="!items.length" class="card empty-state">
      <Icon name="check" :size="52" class="empty-ico" />
      <h4>{{ tab === 'pending' ? '太棒了，待审核队列已清空' : '暂无处理记录' }}</h4>
      <p>{{ tab === 'pending' ? '研发员提交的配方会出现在这里' : '审核过的配方将保留在此处' }}</p>
    </div>

    <div v-else class="qc-list">
      <article v-for="item in items" :key="item.id" class="qc-card card">
        <LazyImage :src="thumbUrl('formula', item.id)" :alt="item.name" ratio="1 / 1" radius="12px" style="width:72px;height:72px" />
        <div class="qc-main min-w-0">
          <div class="qc-line1">
            <span class="mono qc-code">{{ item.code }}</span>
            <h3 class="qc-name ellipsis">{{ item.name }}</h3>
            <StatusBadge :status="item.status" />
          </div>
          <p class="qc-summary ellipsis-2">{{ item.summary }}</p>
          <div class="qc-meta">
            <span><Icon name="folder" :size="13" /> {{ item.category }}</span>
            <span><Icon name="leaf" :size="13" /> {{ item.ingredient_count }} 种原料</span>
            <span><Icon name="user" :size="13" /> {{ item.creator_name }}</span>
            <span><Icon name="send" :size="13" /> 提交于 {{ formatTime(item.submitted_at || item.updated_at) }}</span>
          </div>
        </div>
        <div class="qc-actions">
          <button class="btn btn-sm" @click="router.push(`/formulas/${item.id}`)">
            <Icon name="eye" :size="15" /> 查看详情
          </button>
          <button v-if="item.status === 'pending_qc'" class="btn btn-sm btn-accent" @click="openReview(item)">
            <Icon name="clipboard" :size="15" /> 审核
          </button>
        </div>
      </article>
    </div>

    <!-- 分页 -->
    <div v-if="!loading && total > pageSize" class="pagination">
      <button class="page-btn" :disabled="page === 1" @click="gotoPage(page - 1)"><Icon name="chevronLeft" :size="15" /></button>
      <template v-for="(n, i) in pageNumbers" :key="n">
        <span v-if="i > 0 && pageNumbers[i] - pageNumbers[i - 1] > 1" class="page-ellipsis">…</span>
        <button class="page-btn" :class="{ active: n === page }" @click="gotoPage(n)">{{ n }}</button>
      </template>
      <button class="page-btn" :disabled="page === totalPages" @click="gotoPage(page + 1)"><Icon name="chevronRight" :size="15" /></button>
      <span class="page-info">共 {{ total }} 条</span>
    </div>

    <ReviewDialog :open="reviewOpen" :formula="reviewTarget" @close="reviewOpen = false" @done="onReviewed" />
  </div>
</template>

<style scoped>
.qc-page { display: flex; flex-direction: column; gap: 14px; }
.qc-tabs { display: flex; align-items: center; gap: 6px; padding: 8px 12px; flex-wrap: wrap; }
.qc-tab { display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 18px; border: none; background: transparent; border-radius: 10px; font-size: 14px; font-weight: 700; color: var(--ink-2); cursor: pointer; transition: all .15s; }
.qc-tab:hover { background: var(--bg-soft); }
.qc-tab.active { background: var(--primary); color: #fff; box-shadow: 0 4px 12px -3px rgba(14,122,95,.5); }
.qc-total { margin-left: auto; }

.qc-list { display: flex; flex-direction: column; gap: 12px; }
.qc-card { display: flex; gap: 16px; align-items: center; padding: 16px 18px; transition: box-shadow .15s, transform .15s; }
.qc-card:hover { box-shadow: var(--shadow); }
.qc-main { flex: 1; min-width: 0; }
.qc-line1 { display: flex; align-items: center; gap: 10px; }
.qc-code { font-size: 12px; font-weight: 800; color: var(--primary-deep); background: var(--primary-soft); padding: 2px 8px; border-radius: 6px; flex: none; }
.qc-name { font-size: 16px; font-weight: 700; }
.qc-summary { font-size: 12.5px; color: var(--ink-2); margin: 6px 0 8px; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.qc-meta { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--ink-3); }
.qc-meta span { display: inline-flex; align-items: center; gap: 5px; }
.qc-actions { display: flex; flex-direction: column; gap: 8px; flex: none; }
.page-ellipsis { color: var(--ink-3); padding: 0 2px; }
@media (max-width: 720px) {
  .qc-card { flex-wrap: wrap; }
  .qc-actions { flex-direction: row; width: 100%; }
  .qc-actions .btn { flex: 1; }
  .qc-total { width: 100%; margin-left: 0; }
}
</style>
