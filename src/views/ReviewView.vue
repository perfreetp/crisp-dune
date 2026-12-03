<template>
  <div class="scroll-page review-page">
    <div class="page-head">
      <div class="page-head-text">
        <h2>复核工作台</h2>
        <p>设计复核团队对待复核批量变更单逐条确认或退回；退回必须填写理由，所有操作记录操作人与时间</p>
      </div>
      <div class="reviewer-box">
        <el-icon :size="18" color="#1d4ed8"><UserFilled /></el-icon>
        <div class="reviewer-meta">
          <span class="reviewer-role">复核操作身份（记录到人）</span>
          <el-select v-model="reviewerId" size="small" style="width: 190px" @change="onReviewerChange">
            <el-option v-for="id in reviewerIds" :key="id" :label="identityName(id)" :value="id" />
          </el-select>
        </div>
      </div>
    </div>

    <!-- 筛选栏 -->
    <el-card shadow="never" class="filter-card">
      <div class="filter-bar">
        <el-select v-model="building" placeholder="按楼栋筛选" clearable style="width: 140px" @change="loadOrders">
          <el-option v-for="b in BUILDINGS" :key="b" :label="b" :value="b" />
        </el-select>
        <el-select v-model="statusFilter" style="width: 160px" @change="loadOrders">
          <el-option label="待复核（含部分复核）" value="pending" />
          <el-option label="全部单据" value="all" />
          <el-option label="已全部通过" value="confirmed" />
          <el-option label="已全部退回" value="rejected" />
          <el-option label="部分复核" value="partial_reviewed" />
        </el-select>
        <el-input v-model="keyword" placeholder="变更单号 / 标题 / 条目编号" clearable style="width: 240px" @keyup.enter="loadOrders" @clear="loadOrders" />
        <el-button type="primary" plain :icon="Search" @click="loadOrders">查询</el-button>
        <el-button :icon="Refresh" @click="loadOrders">刷新</el-button>
        <div class="review-quick-stats">
          <span class="qstat pending">待复核条目 <b>{{ pendingEntryTotal }}</b></span>
          <span class="qstat confirmed">已通过 <b>{{ confirmedEntryTotal }}</b></span>
          <span class="qstat rejected">已退回 <b>{{ rejectedEntryTotal }}</b></span>
        </div>
      </div>
    </el-card>

    <div class="review-layout">
      <!-- 左：变更单列表 -->
      <div class="order-list">
        <div v-if="loadingOrders" class="list-loading"><el-icon class="is-loading" :size="22"><Loading /></el-icon>加载变更单…</div>
        <div v-else-if="!orders.length" class="list-empty">
          <el-icon :size="36"><Document /></el-icon>
          <p>没有符合筛选条件的变更单</p>
        </div>
        <div
          v-for="o in orders"
          :key="o.id"
          class="order-card"
          :class="{ active: selectedId === o.id }"
          @click="selectOrder(o.id)"
        >
          <div class="order-card-top">
            <span class="order-id">{{ o.id }}</span>
            <el-tag :type="orderStatusType(o.status)" size="small" effect="light">{{ orderStatusLabel(o.status) }}</el-tag>
          </div>
          <div class="order-title">{{ o.title }}</div>
          <div class="order-meta">
            <el-icon><User /></el-icon>{{ o.submittedBy }}
          </div>
          <div class="order-meta">
            <el-icon><Clock /></el-icon>{{ fmtDateTime(o.submittedAt) }}
          </div>
          <div class="order-counts">
            <span class="cnt pending" v-if="o.counts.pending">待复核 {{ o.counts.pending }}</span>
            <span class="cnt confirmed" v-if="o.counts.confirmed">通过 {{ o.counts.confirmed }}</span>
            <span class="cnt rejected" v-if="o.counts.rejected">退回 {{ o.counts.rejected }}</span>
            <span class="cnt total">共 {{ o.counts.total }} 条</span>
          </div>
        </div>
      </div>

      <!-- 右：单据明细 + 逐条复核 -->
      <el-card shadow="never" class="detail-card">
        <template v-if="selectedOrder">
          <div class="detail-head">
            <div>
              <div class="detail-title-row">
                <h3>{{ selectedOrder.id }} · {{ selectedOrder.title }}</h3>
                <el-tag :type="orderStatusType(selectedOrder.status)">{{ orderStatusLabel(selectedOrder.status) }}</el-tag>
              </div>
              <div class="detail-audit">
                <span><el-icon><User /></el-icon>提交人：{{ selectedOrder.submittedBy }}</span>
                <span><el-icon><Clock /></el-icon>提交时间：{{ fmtDateTime(selectedOrder.submittedAt) }}</span>
                <span class="detail-summary">{{ selectedOrder.summary }}</span>
              </div>
            </div>
            <div class="detail-actions">
              <el-select v-model="entryBuildingFilter" placeholder="单内按楼栋筛选" clearable size="small" style="width: 130px">
                <el-option v-for="b in orderBuildings" :key="b" :label="b" :value="b" />
              </el-select>
              <el-popconfirm
                title="确认将本单所有待复核条目全部通过？"
                confirm-button-text="全部通过"
                cancel-button-text="取消"
                @confirm="batchConfirm"
              >
                <template #reference>
                  <el-button type="success" plain size="small" :disabled="!pendingEntriesInOrder.length">
                    本单全部通过（{{ pendingEntriesInOrder.length }}）
                  </el-button>
                </template>
              </el-popconfirm>
            </div>
          </div>

          <el-table :data="pagedEntries" size="small" border stripe class="entry-table" :max-height="tableMaxHeight" row-key="id">
            <el-table-column label="改造项" min-width="170" fixed="left">
              <template #default="{ row }">
                <div class="entry-loc">
                  <b>{{ row.building }} {{ row.unit }}</b>
                  <span class="entry-id">{{ row.itemId }} · {{ row.type }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="字段" width="86" align="center">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ row.fieldLabel }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="原值 → 新值" min-width="230">
              <template #default="{ row }">
                <div class="diff-cell">
                  <span class="old-v">{{ displayVal(row.field, row.oldValue) }}</span>
                  <el-icon><Right /></el-icon>
                  <span class="new-v">{{ displayVal(row.field, row.newValue) }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="来源" width="92" align="center">
              <template #default="{ row }">
                <el-tag size="small" :type="sourceTag(row.source)" effect="light">{{ sourceLabel(row.source) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="复核状态 / 意见 / 操作人时间" min-width="240">
              <template #default="{ row }">
                <div class="review-cell">
                  <el-tag v-if="row.reviewStatus === 'pending'" type="warning" size="small">待复核</el-tag>
                  <el-tag v-else-if="row.reviewStatus === 'confirmed'" type="success" size="small">已确认</el-tag>
                  <el-tag v-else type="danger" size="small">已退回</el-tag>
                  <div v-if="row.reviewedBy" class="review-audit">
                    {{ row.reviewedBy }} · {{ fmtDateTime(row.reviewedAt) }}
                  </div>
                  <div v-if="row.rejectReason" class="reject-reason">
                    <el-icon><WarningFilled /></el-icon>{{ row.rejectReason }}
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="150" align="center" fixed="right">
              <template #default="{ row }">
                <template v-if="row.reviewStatus === 'pending'">
                  <el-popconfirm title="确认该条变更无误并通过？" confirm-button-text="确认" cancel-button-text="取消" @confirm="doConfirm(row)">
                    <template #reference>
                      <el-button type="success" size="small" :loading="actingId === row.id">确认</el-button>
                    </template>
                  </el-popconfirm>
                  <el-button type="danger" size="small" plain @click="openReject(row)">退回</el-button>
                </template>
                <span v-else class="done-text">已处理</span>
              </template>
            </el-table-column>
          </el-table>

          <div class="table-pager">
            <el-pagination
              v-model:current-page="entryPage"
              v-model:page-size="entryPageSize"
              :total="filteredEntries.length"
              :page-sizes="[20, 50, 100]"
              layout="total, sizes, prev, pager, next"
              small
              background
            />
          </div>
        </template>
        <el-empty v-else description="请选择左侧一张变更单进行复核" />
      </el-card>
    </div>

    <!-- 退回理由弹窗 -->
    <el-dialog v-model="rejectVisible" title="退回变更条目（须填写理由）" width="520px">
      <div v-if="rejectTarget" class="reject-target">
        <div><b>{{ rejectTarget.building }} {{ rejectTarget.unit }}</b> · {{ rejectTarget.itemId }} · {{ rejectTarget.fieldLabel }}</div>
        <div class="diff-cell">
          <span class="old-v">{{ displayVal(rejectTarget.field, rejectTarget.oldValue) }}</span>
          <el-icon><Right /></el-icon>
          <span class="new-v">{{ displayVal(rejectTarget.field, rejectTarget.newValue) }}</span>
        </div>
      </div>
      <el-input
        v-model="rejectReason"
        type="textarea"
        :rows="4"
        maxlength="200"
        show-word-limit
        placeholder="请填写退回理由，例如：预算超出定额区间，请补充概算依据；开工日与同楼栋施工冲突……"
      />
      <template #footer>
        <el-button @click="rejectVisible = false">取消</el-button>
        <el-button type="danger" :loading="acting" @click="doReject">确认退回并记录</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Search, Refresh, UserFilled, User, Clock, Loading, Document, Right,
  WarningFilled,
} from '@element-plus/icons-vue'
import { api } from '../api/client.js'
import { useSessionStore } from '../store/session.js'
import { useCheckStore } from '../store/check.js'
import { BUILDINGS, FIELD_LABELS, formatBudget } from '../../shared/schema.js'
import { fmtDateTime } from '../utils/format.js'

const route = useRoute()
const session = useSessionStore()
const checkStore = useCheckStore()

const orders = ref([])
const loadingOrders = ref(false)
const selectedId = ref(null)
const building = ref('')
const statusFilter = ref('pending')
const keyword = ref('')

const entryBuildingFilter = ref('')
const entryPage = ref(1)
const entryPageSize = ref(50)
const tableMaxHeight = ref(520)

const rejectVisible = ref(false)
const rejectTarget = ref(null)
const rejectReason = ref('')
const acting = ref(false)
const actingId = ref(null)

/** 复核动作使用独立的复核员身份，默认陈工；与清单页提交人（项目办）区分，审计各自到人 */
const reviewerIds = ['review-chen', 'review-zhou']
const reviewerId = ref('review-chen')
const reviewerOperator = computed(
  () => session.identities.find((i) => i.id === reviewerId.value)?.operator || '设计复核团队-陈工',
)
function onReviewerChange() {
  // 同步全局身份，使顶栏与记录页展示一致
  session.switchTo(reviewerId.value)
}
function identityName(id) {
  return session.identities.find((i) => i.id === id)?.operator || id
}

const selectedOrder = computed(() => orders.value.find((o) => o.id === selectedId.value) || null)

const orderBuildings = computed(() => {
  if (!selectedOrder.value) return []
  return [...new Set(selectedOrder.value.entries.map((e) => e.building))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN', { numeric: true }),
  )
})

const filteredEntries = computed(() => {
  if (!selectedOrder.value) return []
  let list = selectedOrder.value.entries
  if (entryBuildingFilter.value) list = list.filter((e) => e.building === entryBuildingFilter.value)
  return list
})
const pagedEntries = computed(() => {
  const start = (entryPage.value - 1) * entryPageSize.value
  return filteredEntries.value.slice(start, start + entryPageSize.value)
})
const pendingEntriesInOrder = computed(() => selectedOrder.value?.entries.filter((e) => e.reviewStatus === 'pending') || [])

const pendingEntryTotal = computed(() => orders.value.reduce((s, o) => s + o.counts.pending, 0))
const confirmedEntryTotal = computed(() => orders.value.reduce((s, o) => s + o.counts.confirmed, 0))
const rejectedEntryTotal = computed(() => orders.value.reduce((s, o) => s + o.counts.rejected, 0))

function orderStatusLabel(s) {
  return { pending: '待复核', partial_reviewed: '部分复核', confirmed: '已全部通过', rejected: '已全部退回' }[s] || s
}
function orderStatusType(s) {
  return { pending: 'warning', partial_reviewed: 'primary', confirmed: 'success', rejected: 'danger' }[s] || 'info'
}
function sourceLabel(src) {
  return { paste: 'Excel 粘贴', batch: '框选批量', edit: '双击编辑', 'review-rework': '退回重编' }[src] || src
}
function sourceTag(src) {
  return { paste: 'warning', batch: 'primary', edit: 'info', 'review-rework': 'danger' }[src] || 'info'
}
function displayVal(field, v) {
  if (field === 'budget') return `${formatBudget(v)} 元`
  return String(v ?? '')
}

async function loadOrders(preferId) {
  loadingOrders.value = true
  try {
    const params = {
      building: building.value,
      keyword: keyword.value,
    }
    if (statusFilter.value === 'pending') {
      // 待复核页签同时包含“部分复核”单据（还有未处理条目）
      params.scope = 'pending'
    } else if (statusFilter.value !== 'all') {
      params.status = statusFilter.value
    }
    const data = await api.orders(params)
    orders.value = data.orders
    // 保持选中；若原选中不在列表则选第一张
    const still = orders.value.find((o) => o.id === selectedId.value)
    if (preferId && orders.value.find((o) => o.id === preferId)) selectedId.value = preferId
    else if (still) selectedId.value = still.id
    else selectedId.value = orders.value[0]?.id || null
    entryPage.value = 1
    entryBuildingFilter.value = ''
    if (selectedOrder.value) checkStore.reconcileOrders([selectedOrder.value])
  } catch (e) {
    ElMessage.error(`变更单加载失败：${e.message}`)
  } finally {
    loadingOrders.value = false
  }
}

function selectOrder(id) {
  selectedId.value = id
  entryPage.value = 1
  entryBuildingFilter.value = ''
}

function replaceOrder(order) {
  const idx = orders.value.findIndex((o) => o.id === order.id)
  if (idx >= 0) orders.value[idx] = order
  else orders.value.unshift(order)
  checkStore.reconcileOrders([order])
}

async function doConfirm(row) {
  actingId.value = row.id
  try {
    const res = await api.reviewEntry(selectedOrder.value.id, row.id, {
      decision: 'confirm',
      operator: reviewerOperator.value,
    })
    if (res.ok) {
      replaceOrder(res.order)
      ElMessage.success(`已确认 ${row.itemId} 的${row.fieldLabel}变更，操作人：${reviewerOperator.value}`)
    } else {
      ElMessage.error(res.error || '操作失败')
    }
  } catch (e) {
    ElMessage.error(`复核操作失败：${e.message}`)
  } finally {
    actingId.value = null
  }
}

function openReject(row) {
  rejectTarget.value = row
  rejectReason.value = ''
  rejectVisible.value = true
}

async function doReject() {
  if (!rejectReason.value.trim()) {
    ElMessage.warning('退回必须填写理由')
    return
  }
  acting.value = true
  try {
    const res = await api.reviewEntry(selectedOrder.value.id, rejectTarget.value.id, {
      decision: 'reject',
      reason: rejectReason.value.trim(),
      operator: reviewerOperator.value,
    })
    if (res.ok) {
      replaceOrder(res.order)
      rejectVisible.value = false
      ElMessage.success(`已退回该条目并记录理由，操作人：${reviewerOperator.value}`)
    } else {
      ElMessage.error(res.error || '操作失败')
    }
  } catch (e) {
    ElMessage.error(`退回操作失败：${e.message}`)
  } finally {
    acting.value = false
  }
}

async function batchConfirm() {
  const pendings = pendingEntriesInOrder.value
  let ok = 0
  for (const row of pendings) {
    try {
      const res = await api.reviewEntry(selectedOrder.value.id, row.id, {
        decision: 'confirm',
        operator: reviewerOperator.value,
      })
      if (res.ok) {
        replaceOrder(res.order)
        ok++
      }
    } catch {
      /* 单条失败继续 */
    }
  }
  ElMessage.success(`本单已批量确认 ${ok} 条，操作人：${reviewerOperator.value}`)
}

onMounted(() => {
  // 进入复核工作台即以复核员身份操作（顶栏身份同步，审计记录到人）
  session.switchTo(reviewerId.value)
  if (route.query.order) {
    statusFilter.value = 'all'
  }
  loadOrders(String(route.query.order || ''))
})
</script>

<style scoped>
.review-page {
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.page-head-text h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #0f274d;
}
.page-head-text p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.reviewer-box {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fff;
  border: 1px solid #dbe4f5;
  border-radius: 10px;
  padding: 8px 12px;
}
.reviewer-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.reviewer-role {
  font-size: 11px;
  color: #94a3b8;
}
.filter-card {
  border-radius: 10px;
}
.filter-card :deep(.el-card__body) {
  padding: 12px 14px;
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.review-quick-stats {
  display: flex;
  gap: 8px;
  margin-left: auto;
  flex-wrap: wrap;
}
.qstat {
  font-size: 12.5px;
  padding: 5px 12px;
  border-radius: 999px;
  background: #f4f6fa;
  color: #475569;
}
.qstat b {
  font-size: 15px;
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
.qstat.pending { background: #fdf6ec; color: #b88230; }
.qstat.confirmed { background: #f0f9eb; color: #529b2e; }
.qstat.rejected { background: #fde2e2; color: #c0392b; }

.review-layout {
  display: grid;
  grid-template-columns: 350px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.order-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100vh - 250px);
  overflow-y: auto;
  padding-right: 4px;
}
.list-loading,
.list-empty {
  text-align: center;
  color: #94a3b8;
  padding: 40px 0;
  font-size: 13px;
}
.list-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.order-card {
  background: #fff;
  border: 1px solid #e4e9f2;
  border-radius: 10px;
  padding: 12px 14px;
  cursor: pointer;
  transition: all 0.15s;
}
.order-card:hover {
  border-color: #9dbcf5;
  box-shadow: 0 4px 14px rgba(31, 68, 145, 0.1);
}
.order-card.active {
  border-color: #2f7cf6;
  box-shadow: 0 0 0 2px rgba(47, 124, 246, 0.18);
  background: #f7faff;
}
.order-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.order-id {
  font-weight: 700;
  color: #1d4ed8;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.order-title {
  font-size: 13.5px;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 8px;
  line-height: 1.45;
}
.order-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}
.order-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 9px;
}
.cnt {
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #64748b;
}
.cnt.pending { background: #fdf6ec; color: #b88230; }
.cnt.confirmed { background: #f0f9eb; color: #529b2e; }
.cnt.rejected { background: #fde2e2; color: #c0392b; }

.detail-card {
  border-radius: 10px;
  min-width: 0;
}
.detail-card :deep(.el-card__body) {
  padding: 14px;
}
.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.detail-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.detail-title-row h3 {
  margin: 0;
  font-size: 16px;
  color: #0f274d;
}
.detail-audit {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 8px;
  font-size: 12.5px;
  color: #64748b;
}
.detail-audit span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.detail-summary {
  color: #1d4ed8;
}
.detail-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.entry-table {
  width: 100%;
}
.entry-loc {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.4;
}
.entry-loc b {
  color: #0f274d;
  font-size: 13px;
}
.entry-id {
  font-size: 11.5px;
  color: #94a3b8;
}
.diff-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12.5px;
}
.old-v {
  color: #94a3b8;
  text-decoration: line-through;
  background: #f5f7fa;
  padding: 1px 7px;
  border-radius: 5px;
  word-break: break-all;
}
.new-v {
  color: #1d4ed8;
  font-weight: 600;
  background: #ecf5ff;
  padding: 1px 7px;
  border-radius: 5px;
  word-break: break-all;
}
.review-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}
.review-audit {
  font-size: 11.5px;
  color: #94a3b8;
}
.reject-reason {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 12px;
  color: #c0392b;
  background: #fde2e2;
  padding: 3px 7px;
  border-radius: 5px;
  line-height: 1.5;
}
.done-text {
  font-size: 12px;
  color: #c0c4cc;
}
.table-pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
.reject-target {
  background: #f7f9fc;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;
  font-size: 13px;
  color: #0f274d;
}
.reject-target .diff-cell {
  margin-top: 8px;
}
@media (max-width: 1200px) {
  .review-layout { grid-template-columns: 1fr; }
  .order-list { max-height: 320px; }
}
</style>
