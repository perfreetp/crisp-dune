<script setup>
import { ref, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, thumbUrl } from '@/api/http'
import { usePagedList } from '@/composables/usePagedList'
import { useAuthStore } from '@/stores/auth'
import { formatTime, DELIVERY_STATUS } from '@/utils/format'
import Icon from '@/components/Icon.vue'
import VirtualList from '@/components/VirtualList.vue'
import LazyImage from '@/components/LazyImage.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const q = ref(String(route.query.q || ''))
const status = ref(String(route.query.status || ''))

const TABS = [
  { key: '', label: '全部' },
  { key: 'pending_confirm', label: '待客户确认' },
  { key: 'confirmed', label: '已确认' },
]

const list = usePagedList((params, signal) => api.deliveries(params, signal), { pageSize: 40 })

function params() { return { q: q.value.trim(), status: status.value } }
let timer
function onSearch() { clearTimeout(timer); timer = setTimeout(() => list.loadFirst(params()), 320) }
function setStatus(key) {
  status.value = key
  router.replace({ query: { ...route.query, status: key || undefined } })
  list.loadFirst(params())
}
watch(() => route.query.status, (v) => {
  const next = String(v || '')
  if (next !== status.value) { status.value = next; list.loadFirst(params()) }
})
onMounted(() => { if (route.query.status || route.query.q) list.loadFirst(params()) })
</script>

<template>
  <div class="page dl-page">
    <div class="page-head">
      <div>
        <h2 class="page-title"><Icon name="truck" :size="22" /> 交付记录</h2>
        <p class="page-sub">
          {{ auth.isCustomer ? '您名下的交付单 · 确认页为只读客户视图，内部配方比例已隐藏' : '审核通过后自动生成的交付单 · 长列表虚拟滚动，支持分页加载' }}
        </p>
      </div>
    </div>

    <div class="toolbar card">
      <div class="search-box" style="width: 260px; max-width: 100%">
        <Icon name="search" class="search-ico" />
        <input v-model="q" class="input" placeholder="搜索交付单号 / 配方名 / 客户" @input="onSearch" />
      </div>
      <div class="status-chips">
        <button v-for="t in TABS" :key="t.key" class="chip" :class="{ active: status === t.key }" @click="setStatus(t.key)">{{ t.label }}</button>
      </div>
    </div>

    <div class="list-card card">
      <VirtualList
        :items="list.items.value"
        :item-height="100"
        :loading="list.loading.value"
        :loading-more="list.loadingMore.value"
        :has-more="list.hasMore.value"
        :skeleton-count="7"
        @reach-end="list.loadMore()"
      >
        <template #default="{ item }">
          <div class="dl-row" @click="router.push(`/deliveries/${item.id}`)">
            <LazyImage :src="thumbUrl('formula', item.formula_id)" :alt="item.formula_name" ratio="1 / 1" radius="12px" class="row-thumb" />
            <div class="row-main min-w-0">
              <div class="row-line1">
                <span class="dl-code mono">{{ item.code }}</span>
                <span class="dl-name ellipsis">{{ item.formula_name }}</span>
                <StatusBadge :status="item.status" kind="delivery" />
              </div>
              <div class="row-line2">
                <span class="mono">{{ item.formula_code }}</span>
                <span class="sep">·</span>{{ item.category }}
                <template v-if="!auth.isCustomer">
                  <span class="sep">·</span><Icon name="users" :size="13" /> {{ item.customer_name }}（{{ item.customer_org }}）
                </template>
              </div>
              <div class="row-line3">
                <span class="meta-pill"><Icon name="box" :size="13" /> {{ item.spec }}</span>
                <span class="meta-pill"><Icon name="clock" :size="13" /> 出具 {{ formatTime(item.issued_at || item.created_at) }}</span>
                <span v-if="item.status === 'confirmed'" class="meta-pill done">
                  <Icon name="confirm" :size="13" /> {{ item.confirmer_name }} 已于 {{ formatTime(item.confirmed_at) }} 确认
                </span>
              </div>
            </div>
            <span class="row-go">
              <span class="go-text">{{ item.status === 'pending_confirm' && auth.isCustomer ? '去确认' : '查看详情' }}</span>
              <Icon name="chevronRight" :size="20" />
            </span>
          </div>
        </template>
        <template #empty>
          <div class="empty-state">
            <Icon name="truck" :size="52" class="empty-ico" />
            <h4>暂无交付单</h4>
            <p>配方经品控审核通过后会自动生成交付单</p>
          </div>
        </template>
      </VirtualList>
    </div>

    <div v-if="list.error.value" class="notice notice-danger mt-16">
      <Icon name="alert" :size="17" /><span>加载失败：{{ list.error.value }} <button class="btn btn-xs" style="margin-left:8px" @click="list.refresh()">重试</button></span>
    </div>
  </div>
</template>

<style scoped>
.dl-page { display: flex; flex-direction: column; gap: 14px; }
.toolbar { display: flex; align-items: center; gap: 12px; padding: 12px 16px; flex-wrap: wrap; }
.status-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.toolbar .chip { height: 30px; font-size: 12.5px; padding: 0 13px; }
.list-card { padding: 6px 8px; height: calc(100dvh - 250px); min-height: 460px; overflow: hidden; }
@media (max-width: 860px) { .list-card { height: calc(100dvh - 290px); min-height: 420px; } }

.dl-row {
  height: 100%; display: flex; align-items: center; gap: 14px; padding: 10px 12px; margin: 2px 4px;
  border-radius: 14px; cursor: pointer; border: 1px solid transparent; transition: all .15s;
}
.dl-row:hover { background: var(--surface); border-color: var(--line); box-shadow: var(--shadow); }
.row-thumb { width: 72px; height: 72px; }
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.row-line1 { display: flex; align-items: center; gap: 9px; }
.dl-code { font-size: 12.5px; font-weight: 800; color: var(--info); background: var(--info-soft); padding: 2px 8px; border-radius: 6px; flex: none; }
.dl-name { font-size: 15px; font-weight: 700; }
.row-line2 { font-size: 12px; color: var(--ink-3); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sep { opacity: .6; }
.row-line3 { display: flex; gap: 8px; flex-wrap: wrap; }
.meta-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--ink-2); background: var(--bg-soft); padding: 2px 8px; border-radius: 6px; }
.meta-pill .icon-svg { color: var(--ink-3); }
.meta-pill.done { color: var(--primary-deep); background: var(--primary-soft); font-weight: 600; }
.row-go { display: flex; align-items: center; gap: 4px; color: var(--ink-3); flex: none; }
.go-text { font-size: 12.5px; font-weight: 700; color: var(--primary); opacity: 0; transition: opacity .15s; }
.dl-row:hover .go-text { opacity: 1; }
.dl-row:hover .row-go { color: var(--primary); }
@media (max-width: 720px) { .go-text { display: none; } }
</style>
