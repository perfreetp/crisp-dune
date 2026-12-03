<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, thumbUrl } from '@/api/http'
import { usePagedList } from '@/composables/usePagedList'
import { useAuthStore } from '@/stores/auth'
import { formatTime, FORMULA_STATUS } from '@/utils/format'
import Icon from '@/components/Icon.vue'
import VirtualList from '@/components/VirtualList.vue'
import LazyImage from '@/components/LazyImage.vue'
import StatusBadge from '@/components/StatusBadge.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const q = ref(String(route.query.q || ''))
const status = ref(String(route.query.status || ''))
const category = ref(String(route.query.category || ''))

const STATUS_TABS = [
  { key: '', label: '全部' },
  { key: 'draft', label: '草稿' },
  { key: 'pending_qc', label: '待审核' },
  { key: 'rejected', label: '已退回' },
  { key: 'approved', label: '已通过' },
]

const list = usePagedList((params, signal) => api.formulas(params, signal), { pageSize: 40 })

function buildParams() {
  return { q: q.value.trim(), status: status.value, category: category.value }
}

let debounceTimer = null
function onSearch() {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => list.loadFirst(buildParams()), 320)
}
function setStatus(key) {
  status.value = key
  router.replace({ query: { ...route.query, status: key || undefined } })
  list.loadFirst(buildParams())
}
function onCategory() { list.loadFirst(buildParams()) }

watch(() => route.query.status, (v) => {
  const next = String(v || '')
  if (next !== status.value) { status.value = next; list.loadFirst(buildParams()) }
})

onMounted(() => {
  // usePagedList immediate 已用空参数加载；若路由带 query 则按 query 重新加载
  if (route.query.status || route.query.q || route.query.category) list.loadFirst(buildParams())
})

function openDetail(item) { router.push(`/formulas/${item.id}`) }

const categories = computed(() => auth.categories || [])
</script>

<template>
  <div class="page lib-page">
    <div class="page-head">
      <div>
        <h2 class="page-title"><Icon name="flask" :size="22" /> 配方库</h2>
        <p class="page-sub">共 {{ list.total.value }} 张配方单 · 长列表虚拟滚动，缩略图进入视口才加载 · 接口分页 + 模拟延迟</p>
      </div>
      <div class="page-actions">
        <button v-if="auth.isRd" class="btn btn-primary" @click="router.push('/formulas/new')">
          <Icon name="plus" :size="16" /> 新建配方单
        </button>
      </div>
    </div>

    <!-- 筛选工具栏 -->
    <div class="toolbar card">
      <div class="search-box" style="width: 260px; max-width: 100%">
        <Icon name="search" class="search-ico" />
        <input v-model="q" class="input" placeholder="搜索配方名称 / 编号 / 摘要" @input="onSearch" />
      </div>
      <div class="status-chips">
        <button
          v-for="t in STATUS_TABS" :key="t.key"
          class="chip" :class="{ active: status === t.key }"
          @click="setStatus(t.key)"
        >{{ t.label }}</button>
      </div>
      <select v-model="category" class="select" style="width: 150px" @change="onCategory">
        <option value="">全部品类</option>
        <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
      </select>
    </div>

    <div class="list-card card">
      <VirtualList
        :items="list.items.value"
        :item-height="104"
        :loading="list.loading.value"
        :loading-more="list.loadingMore.value"
        :has-more="list.hasMore.value"
        :skeleton-count="7"
        @reach-end="list.loadMore()"
      >
        <template #default="{ item }">
          <div class="formula-row" @click="openDetail(item)">
            <LazyImage
              :src="thumbUrl('formula', item.id)"
              :alt="item.name"
              ratio="1 / 1"
              radius="12px"
              class="row-thumb"
            />
            <div class="row-main min-w-0">
              <div class="row-line1">
                <span class="row-name ellipsis">{{ item.name }}</span>
                <StatusBadge :status="item.status" />
              </div>
              <div class="row-line2 mono">{{ item.code }} · {{ item.category }} · {{ item.spec || '—' }}</div>
              <div class="row-line3">
                <span class="meta-pill"><Icon name="leaf" :size="13" /> {{ item.ingredient_count }} 种原料</span>
                <span class="meta-pill"><Icon name="user" :size="13" /> {{ item.creator_name }}</span>
                <span class="meta-pill"><Icon name="clock" :size="13" /> 更新 {{ formatTime(item.updated_at) }}</span>
                <span class="meta-pill version">v{{ item.version }}</span>
              </div>
            </div>
            <span class="row-arrow"><Icon name="chevronRight" :size="20" /></span>
          </div>
        </template>
        <template #empty>
          <div class="empty-state">
            <Icon name="flask" :size="52" class="empty-ico" />
            <h4>没有符合条件的配方单</h4>
            <p>试试调整搜索关键词或状态筛选</p>
          </div>
        </template>
      </VirtualList>
    </div>

    <div v-if="list.error.value" class="notice notice-danger mt-16">
      <Icon name="alert" :size="17" />
      <span>列表加载失败：{{ list.error.value }}
        <button class="btn btn-xs" style="margin-left:8px" @click="list.refresh()">重试</button>
      </span>
    </div>
  </div>
</template>

<style scoped>
.lib-page { display: flex; flex-direction: column; gap: 14px; }
.toolbar { display: flex; align-items: center; gap: 12px; padding: 12px 16px; flex-wrap: wrap; }
.status-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
.toolbar .chip { height: 30px; font-size: 12.5px; padding: 0 13px; }

.list-card { padding: 6px 8px; height: calc(100dvh - 268px); min-height: 460px; overflow: hidden; }
@media (max-width: 860px) { .list-card { height: calc(100dvh - 300px); min-height: 420px; } }

.formula-row {
  height: 100%; display: flex; align-items: center; gap: 14px;
  padding: 10px 12px; margin: 2px 4px; border-radius: 14px; cursor: pointer;
  border: 1px solid transparent; transition: background .15s, border-color .15s, box-shadow .15s;
}
.formula-row:hover { background: var(--surface); border-color: var(--line); box-shadow: var(--shadow); }
.row-thumb { width: 76px; height: 76px; }
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.row-line1 { display: flex; align-items: center; gap: 10px; }
.row-name { font-size: 15.5px; font-weight: 700; color: var(--ink); }
.row-line2 { font-size: 12px; color: var(--ink-3); }
.row-line3 { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.meta-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--ink-2); background: var(--bg-soft); padding: 2px 8px; border-radius: 6px; }
.meta-pill .icon-svg { color: var(--ink-3); }
.meta-pill.version { font-family: var(--mono); color: var(--primary-deep); background: var(--primary-soft); font-weight: 700; }
.row-arrow { color: var(--ink-3); flex: none; transition: transform .15s, color .15s; }
.formula-row:hover .row-arrow { color: var(--primary); transform: translateX(3px); }
</style>
