<template>
  <div class="scroll-page records-page">
    <div class="page-head">
      <div class="page-head-text">
        <h2>变更记录与审计台账</h2>
        <p>每一次统一提交、逐条确认与退回都记录操作人、操作时间和退回理由，可按动作 / 楼栋 / 关键字检索</p>
      </div>
      <el-button :icon="Refresh" @click="load">刷新记录</el-button>
    </div>

    <el-card shadow="never" class="record-card">
      <el-tabs v-model="tab">
        <!-- 审计日志 -->
        <el-tab-pane name="audit">
          <div class="filter-bar">
            <el-select v-model="actionFilter" style="width: 150px">
              <el-option label="全部动作" value="all" />
              <el-option label="提交变更单" value="submit" />
              <el-option label="确认通过" value="confirmed" />
              <el-option label="退回" value="rejected" />
            </el-select>
            <el-select v-model="buildingFilter" placeholder="全部楼栋" clearable style="width: 130px">
              <el-option v-for="b in BUILDINGS" :key="b" :label="b" :value="b" />
            </el-select>
            <el-input v-model="kw" placeholder="单号 / 改造项编号 / 操作人 / 理由" clearable style="width: 280px" />
            <span class="result-count">共 {{ filteredEvents.length }} 条审计记录</span>
          </div>

          <el-table :data="pagedEvents" size="small" border stripe class="audit-table" row-key="id">
            <el-table-column label="时间" width="170">
              <template #default="{ row }">
                <span class="mono">{{ fmtDateTime(row.time) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="动作" width="110" align="center">
              <template #default="{ row }">
                <el-tag :type="actionTag(row.type)" size="small" effect="dark">{{ actionLabel(row.type) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作人（团队）" width="200">
              <template #default="{ row }">
                <span class="operator">{{ row.operator }}</span>
              </template>
            </el-table-column>
            <el-table-column label="关联变更单" width="150">
              <template #default="{ row }">
                <el-link type="primary" :underline="false" @click="goOrder(row.orderId)">{{ row.orderId }}</el-link>
              </template>
            </el-table-column>
            <el-table-column label="改造项 / 位置" min-width="200">
              <template #default="{ row }">
                <span v-if="row.itemId">{{ row.itemId }} · {{ row.building }} {{ row.unit }} · {{ row.fieldLabel }}</span>
                <span v-else class="muted">整单提交（{{ row.entryCount }} 条改动）</span>
              </template>
            </el-table-column>
            <el-table-column label="内容 / 退回理由" min-width="260">
              <template #default="{ row }">
                <span>{{ row.text }}</span>
                <div v-if="row.reason" class="reason-line">理由：{{ row.reason }}</div>
              </template>
            </el-table-column>
          </el-table>

          <div class="pager">
            <el-pagination
              v-model:current-page="eventPage"
              v-model:page-size="eventPageSize"
              :total="filteredEvents.length"
              :page-sizes="[20, 50, 100, 200]"
              layout="total, sizes, prev, pager, next, jumper"
              small
              background
            />
          </div>
        </el-tab-pane>

        <!-- 变更单台账 -->
        <el-tab-pane name="orders">
          <div class="filter-bar">
            <el-select v-model="orderStatusFilter" style="width: 170px">
              <el-option label="全部状态" value="all" />
              <el-option label="待复核" value="pending" />
              <el-option label="部分复核" value="partial_reviewed" />
              <el-option label="已全部通过" value="confirmed" />
              <el-option label="已全部退回" value="rejected" />
            </el-select>
            <el-input v-model="orderKw" placeholder="单号 / 标题" clearable style="width: 240px" />
            <span class="result-count">共 {{ filteredOrders.length }} 张变更单</span>
          </div>

          <el-table :data="pagedOrders" size="small" border stripe row-key="id" :expand-row-keys="expandedKeys" @expand-change="onExpand">
            <el-table-column type="expand">
              <template #default="{ row }">
                <div class="expand-wrap">
                  <el-table :data="row.entries" size="small" border>
                    <el-table-column label="改造项" min-width="170">
                      <template #default="{ row: e }">
                        <b>{{ e.building }} {{ e.unit }}</b>
                        <span class="muted"> · {{ e.itemId }} · {{ e.type }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="字段" width="80" align="center">
                      <template #default="{ row: e }">{{ e.fieldLabel }}</template>
                    </el-table-column>
                    <el-table-column label="变更内容" min-width="220">
                      <template #default="{ row: e }">
                        <span class="old-v">{{ displayVal(e.field, e.oldValue) }}</span>
                        <el-icon><Right /></el-icon>
                        <span class="new-v">{{ displayVal(e.field, e.newValue) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column label="复核结论" width="100" align="center">
                      <template #default="{ row: e }">
                        <el-tag v-if="e.reviewStatus === 'pending'" type="warning" size="small">待复核</el-tag>
                        <el-tag v-else-if="e.reviewStatus === 'confirmed'" type="success" size="small">已确认</el-tag>
                        <el-tag v-else type="danger" size="small">已退回</el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column label="复核人 / 时间 / 理由" min-width="260">
                      <template #default="{ row: e }">
                        <span v-if="e.reviewedBy">{{ e.reviewedBy }} · {{ fmtDateTime(e.reviewedAt) }}</span>
                        <span v-else class="muted">尚未复核</span>
                        <div v-if="e.rejectReason" class="reason-line">退回理由：{{ e.rejectReason }}</div>
                      </template>
                    </el-table-column>
                  </el-table>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="变更单号" width="150">
              <template #default="{ row }"><b class="mono link-like" @click="goOrder(row.id)">{{ row.id }}</b></template>
            </el-table-column>
            <el-table-column label="标题" min-width="220" prop="title" />
            <el-table-column label="提交人" width="180" prop="submittedBy" />
            <el-table-column label="提交时间" width="170">
              <template #default="{ row }"><span class="mono">{{ fmtDateTime(row.submittedAt) }}</span></template>
            </el-table-column>
            <el-table-column label="状态" width="120" align="center">
              <template #default="{ row }">
                <el-tag :type="orderStatusType(row.status)" size="small">{{ orderStatusLabel(row.status) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="条目（待/过/退）" width="150" align="center">
              <template #default="{ row }">
                <span class="cnt-pending">{{ row.counts.pending }}</span> /
                <span class="cnt-ok">{{ row.counts.confirmed }}</span> /
                <span class="cnt-rej">{{ row.counts.rejected }}</span>
              </template>
            </el-table-column>
          </el-table>

          <div class="pager">
            <el-pagination
              v-model:current-page="orderPage"
              v-model:page-size="orderPageSize"
              :total="filteredOrders.length"
              :page-sizes="[10, 20, 50]"
              layout="total, sizes, prev, pager, next"
              small
              background
            />
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Refresh, Right } from '@element-plus/icons-vue'
import { api } from '../api/client.js'
import { BUILDINGS, formatBudget } from '../../shared/schema.js'
import { fmtDateTime } from '../utils/format.js'

const router = useRouter()
const orders = ref([])
const tab = ref('audit')

const actionFilter = ref('all')
const buildingFilter = ref('')
const kw = ref('')
const eventPage = ref(1)
const eventPageSize = ref(50)

const orderStatusFilter = ref('all')
const orderKw = ref('')
const orderPage = ref(1)
const orderPageSize = ref(20)
const expandedKeys = ref([])

async function load() {
  try {
    const data = await api.orders({ scope: 'all' })
    orders.value = data.orders
  } catch (e) {
    ElMessage.error(`记录加载失败：${e.message}`)
  }
}

/** 把单据 + 条目摊平成审计事件流 */
const events = computed(() => {
  const list = []
  for (const o of orders.value) {
    list.push({
      id: `submit-${o.id}`,
      time: o.submittedAt,
      type: 'submit',
      operator: o.submittedBy,
      orderId: o.id,
      entryCount: o.entries.length,
      text: `提交批量变更单，共 ${o.entries.length} 条改动`,
      building: o.entries[0]?.building || '',
    })
    for (const e of o.entries) {
      if (!e.reviewedAt) continue
      list.push({
        id: `review-${e.id}`,
        time: e.reviewedAt,
        type: e.reviewStatus,
        operator: e.reviewedBy || '复核员',
        orderId: o.id,
        itemId: e.itemId,
        building: e.building,
        unit: e.unit,
        fieldLabel: e.fieldLabel,
        text: `${e.reviewStatus === 'confirmed' ? '确认通过' : '退回'} ${e.itemId} 的「${e.fieldLabel}」变更`,
        reason: e.rejectReason,
      })
    }
  }
  return list.sort((a, b) => (a.time < b.time ? 1 : -1))
})

const filteredEvents = computed(() =>
  events.value.filter((ev) => {
    if (actionFilter.value !== 'all' && ev.type !== actionFilter.value) return false
    if (buildingFilter.value && ev.building !== buildingFilter.value) return false
    if (kw.value.trim()) {
      const k = kw.value.trim().toLowerCase()
      const hay = `${ev.orderId} ${ev.itemId || ''} ${ev.operator} ${ev.text} ${ev.reason || ''}`.toLowerCase()
      if (!hay.includes(k)) return false
    }
    return true
  }),
)
const pagedEvents = computed(() => {
  const s = (eventPage.value - 1) * eventPageSize.value
  return filteredEvents.value.slice(s, s + eventPageSize.value)
})

const filteredOrders = computed(() =>
  orders.value.filter((o) => {
    if (orderStatusFilter.value !== 'all' && o.status !== orderStatusFilter.value) return false
    if (orderKw.value.trim()) {
      const k = orderKw.value.trim().toLowerCase()
      if (!o.id.toLowerCase().includes(k) && !o.title.toLowerCase().includes(k)) return false
    }
    return true
  }),
)
const pagedOrders = computed(() => {
  const s = (orderPage.value - 1) * orderPageSize.value
  return filteredOrders.value.slice(s, s + orderPageSize.value)
})

function actionLabel(t) {
  return { submit: '提交', confirmed: '确认通过', rejected: '退回' }[t] || t
}
function actionTag(t) {
  return { submit: 'primary', confirmed: 'success', rejected: 'danger' }[t] || 'info'
}
function orderStatusLabel(s) {
  return { pending: '待复核', partial_reviewed: '部分复核', confirmed: '已全部通过', rejected: '已全部退回' }[s] || s
}
function orderStatusType(s) {
  return { pending: 'warning', partial_reviewed: 'primary', confirmed: 'success', rejected: 'danger' }[s] || 'info'
}
function displayVal(field, v) {
  if (field === 'budget') return `${formatBudget(v)} 元`
  return String(v ?? '')
}
function onExpand(row, expanded) {
  expandedKeys.value = expanded.length ? expanded.map((r) => r.id) : []
}
function goOrder(id) {
  router.push({ path: '/review', query: { order: id } })
}

onMounted(load)
</script>

<style scoped>
.records-page {
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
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
.record-card {
  border-radius: 12px;
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.result-count {
  font-size: 12.5px;
  color: #64748b;
  margin-left: auto;
}
.mono {
  font-variant-numeric: tabular-nums;
  font-size: 12.5px;
}
.operator {
  font-weight: 600;
  color: #0f274d;
  font-size: 12.5px;
}
.muted {
  color: #94a3b8;
  font-size: 12px;
}
.reason-line {
  margin-top: 3px;
  color: #c0392b;
  font-size: 12px;
  line-height: 1.5;
}
.pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
.expand-wrap {
  padding: 10px 14px;
  background: #f8fafc;
}
.link-like {
  cursor: pointer;
  color: #1d4ed8;
}
.link-like:hover {
  text-decoration: underline;
}
.old-v {
  color: #94a3b8;
  text-decoration: line-through;
  background: #f5f7fa;
  padding: 1px 7px;
  border-radius: 5px;
  margin-right: 4px;
}
.new-v {
  color: #1d4ed8;
  font-weight: 600;
  background: #ecf5ff;
  padding: 1px 7px;
  border-radius: 5px;
}
.cnt-pending { color: #d48806; font-weight: 700; }
.cnt-ok { color: #2f8f46; font-weight: 700; }
.cnt-rej { color: #d9363e; font-weight: 700; }
</style>
