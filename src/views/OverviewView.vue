<template>
  <div class="scroll-page overview-page" v-loading="loading">
    <div class="page-head">
      <div class="page-head-text">
        <h2>核对工作概览</h2>
        <p>数据来自本地模拟服务实时统计：清单规模、复核口径数量与涉及预算、楼栋分布与最新操作动态</p>
      </div>
      <div class="head-actions">
        <el-button :icon="Refresh" @click="load">刷新统计</el-button>
        <el-button type="primary" @click="router.push('/checklist')">进入清单核对</el-button>
      </div>
    </div>

    <!-- KPI 卡片 -->
    <div class="kpi-grid">
      <div class="kpi-card kpi-total">
        <div class="kpi-icon"><el-icon :size="26"><Files /></el-icon></div>
        <div class="kpi-body">
          <div class="kpi-label">改造项清单总量</div>
          <div class="kpi-value">{{ (stats?.itemTotal || 0).toLocaleString('zh-CN') }} <small>行</small></div>
          <div class="kpi-sub">清单预算合计 {{ budgetWan(stats?.budgetTotal) }} 元</div>
        </div>
      </div>
      <div class="kpi-card kpi-checked">
        <div class="kpi-icon"><el-icon :size="26"><CircleCheckFilled /></el-icon></div>
        <div class="kpi-body">
          <div class="kpi-label">已核对通过（变更条目）</div>
          <div class="kpi-value">{{ stats?.checkedCount || 0 }} <small>条</small></div>
          <div class="kpi-sub">涉及预算 {{ budgetWan(stats?.checkedBudget) }} 元</div>
        </div>
      </div>
      <div class="kpi-card kpi-pending">
        <div class="kpi-icon"><el-icon :size="26"><Clock /></el-icon></div>
        <div class="kpi-body">
          <div class="kpi-label">待复核（变更条目）</div>
          <div class="kpi-value">{{ stats?.pendingCount || 0 }} <small>条</small></div>
          <div class="kpi-sub">涉及预算 {{ budgetWan(stats?.pendingBudget) }} 元 · {{ stats?.orderTotal || 0 }} 张变更单</div>
        </div>
      </div>
      <div class="kpi-card kpi-rejected">
        <div class="kpi-icon"><el-icon :size="26"><CircleCloseFilled /></el-icon></div>
        <div class="kpi-body">
          <div class="kpi-label">被退回（变更条目）</div>
          <div class="kpi-value">{{ stats?.rejectedCount || 0 }} <small>条</small></div>
          <div class="kpi-sub">涉及预算 {{ budgetWan(stats?.rejectedBudget) }} 元</div>
        </div>
      </div>
    </div>

    <div class="ov-grid">
      <!-- 楼栋复核分布 -->
      <el-card shadow="never" class="panel building-panel">
        <template #header>
          <div class="panel-head">
            <span>各楼栋核对进展（变更条目数）</span>
            <el-radio-group v-model="buildingMetric" size="small">
              <el-radio-button value="count">条目数</el-radio-button>
              <el-radio-button value="budget">涉及预算(万)</el-radio-button>
            </el-radio-group>
          </div>
        </template>
        <div class="building-bars">
          <div v-for="b in stats?.byBuilding || []" :key="b.building" class="b-row">
            <span class="b-name">{{ b.building }}</span>
            <div class="b-track">
              <div class="b-bar-stack" :style="{ width: barWidth(b) + '%' }">
                <span class="seg seg-checked" :style="{ width: segWidth(b, 'checked') + '%' }" :title="`已核对 ${b.checked} 条`"></span>
                <span class="seg seg-pending" :style="{ width: segWidth(b, 'pending') + '%' }" :title="`待复核 ${b.pending} 条`"></span>
                <span class="seg seg-rejected" :style="{ width: segWidth(b, 'rejected') + '%' }" :title="`退回 ${b.rejected} 条`"></span>
              </div>
            </div>
            <span class="b-nums">
              <i class="dot d-checked"></i>{{ b.checked }}
              <i class="dot d-pending"></i>{{ b.pending }}
              <i class="dot d-rejected"></i>{{ b.rejected }}
            </span>
          </div>
        </div>
        <div class="legend">
          <span><i class="dot d-checked"></i>已核对</span>
          <span><i class="dot d-pending"></i>待复核</span>
          <span><i class="dot d-rejected"></i>被退回</span>
        </div>
      </el-card>

      <!-- 清单状态分布 + 动态 -->
      <div class="ov-right">
        <el-card shadow="never" class="panel status-panel">
          <template #header><span>清单改造状态分布（全部 {{ (stats?.itemTotal || 0).toLocaleString() }} 行）</span></template>
          <div v-for="s in stats?.statusDist || []" :key="s.status" class="status-row">
            <span class="status-name">
              <span class="status-pill-mini" :data-status="s.status">{{ s.status }}</span>
            </span>
            <div class="status-track">
              <div class="status-bar" :data-status="s.status" :style="{ width: statusPercent(s.count) + '%' }"></div>
            </div>
            <span class="status-count">{{ s.count.toLocaleString() }}</span>
            <span class="status-budget">{{ budgetWan(s.budget) }}</span>
          </div>
        </el-card>

        <el-card shadow="never" class="panel activity-panel">
          <template #header>
            <div class="panel-head">
              <span>最近操作动态（谁在什么时间做了什么）</span>
              <el-button link type="primary" @click="router.push('/records')">全部记录 →</el-button>
            </div>
          </template>
          <el-timeline class="act-timeline">
            <el-timeline-item
              v-for="a in stats?.activities || []"
              :key="a.id"
              :type="actType(a.type)"
              :timestamp="fmtDateTime(a.time)"
              placement="top"
              size="normal"
            >
              <div class="act-text">
                <el-tag size="small" :type="actTag(a.type)" effect="plain">{{ actLabel(a.type) }}</el-tag>
                <span class="act-operator">{{ a.operator }}</span>
                <span class="act-desc">{{ a.text }}</span>
              </div>
              <div v-if="a.reason" class="act-reason">退回理由：{{ a.reason }}</div>
            </el-timeline-item>
          </el-timeline>
        </el-card>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Refresh, Files, CircleCheckFilled, Clock, CircleCloseFilled,
} from '@element-plus/icons-vue'
import { api } from '../api/client.js'
import { fmtDateTime, budgetWan } from '../utils/format.js'

const router = useRouter()
const stats = ref(null)
const loading = ref(false)
const buildingMetric = ref('count')

async function load() {
  loading.value = true
  try {
    stats.value = await api.overview()
  } catch (e) {
    ElMessage.error(`概览统计加载失败：${e.message}`)
  } finally {
    loading.value = false
  }
}

const maxBuildingValue = computed(() => {
  if (!stats.value) return 1
  const vals = stats.value.byBuilding.map((b) =>
    buildingMetric.value === 'count' ? b.checked + b.pending + b.rejected : b.changeBudget / 10000,
  )
  return Math.max(1, ...vals)
})

function barWidth(b) {
  const v = buildingMetric.value === 'count' ? b.checked + b.pending + b.rejected : b.changeBudget / 10000
  return Math.max(v > 0 ? 3 : 0, (v / maxBuildingValue.value) * 100)
}
function segWidth(b, key) {
  const total = b.checked + b.pending + b.rejected
  if (buildingMetric.value === 'count') {
    return total ? (b[key] / total) * 100 : 0
  }
  // 预算模式下三段没有拆分预算，按条目数比例近似堆叠
  return total ? (b[key] / total) * 100 : 0
}
function statusPercent(count) {
  return stats.value ? (count / stats.value.itemTotal) * 100 : 0
}
function actType(t) {
  return { submit: 'primary', confirmed: 'success', rejected: 'danger' }[t] || 'info'
}
function actTag(t) {
  return { submit: 'primary', confirmed: 'success', rejected: 'danger' }[t] || 'info'
}
function actLabel(t) {
  return { submit: '提交', confirmed: '确认通过', rejected: '退回' }[t] || t
}

onMounted(load)
</script>

<style scoped>
.overview-page {
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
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
.head-actions {
  display: flex;
  gap: 8px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.kpi-card {
  display: flex;
  align-items: center;
  gap: 14px;
  background: #fff;
  border: 1px solid #e6ebf4;
  border-radius: 14px;
  padding: 18px 18px;
  position: relative;
  overflow: hidden;
}
.kpi-card::after {
  content: '';
  position: absolute;
  right: -24px;
  top: -24px;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  opacity: 0.08;
  background: currentColor;
}
.kpi-icon {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.kpi-total { color: #1d4ed8; }
.kpi-total .kpi-icon { background: #e8f0fe; color: #1d4ed8; }
.kpi-checked { color: #2f8f46; }
.kpi-checked .kpi-icon { background: #e8f7ee; color: #2f8f46; }
.kpi-pending { color: #b88230; }
.kpi-pending .kpi-icon { background: #fdf3e2; color: #d48806; }
.kpi-rejected { color: #c0392b; }
.kpi-rejected .kpi-icon { background: #fde8e8; color: #d9363e; }
.kpi-label {
  font-size: 13px;
  color: #64748b;
}
.kpi-value {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.kpi-value small {
  font-size: 13px;
  font-weight: 500;
  color: #94a3b8;
}
.kpi-sub {
  font-size: 12px;
  color: #94a3b8;
  margin-top: 2px;
}

.ov-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.panel {
  border-radius: 12px;
  margin-bottom: 14px;
}
.panel :deep(.el-card__header) {
  padding: 12px 16px;
  font-weight: 600;
  color: #0f274d;
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.building-bars {
  display: flex;
  flex-direction: column;
  gap: 9px;
  max-height: 380px;
  overflow-y: auto;
  padding-right: 6px;
}
.b-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 130px;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}
.b-name {
  font-weight: 600;
  color: #334155;
}
.b-track {
  height: 16px;
  background: #f1f5f9;
  border-radius: 8px;
  overflow: hidden;
}
.b-bar-stack {
  height: 100%;
  display: flex;
  border-radius: 8px;
  overflow: hidden;
  transition: width 0.4s ease;
  min-width: 2px;
}
.seg {
  height: 100%;
  display: block;
}
.seg-checked { background: linear-gradient(90deg, #52c41a, #389e0d); }
.seg-pending { background: linear-gradient(90deg, #f7c948, #e6a23c); }
.seg-rejected { background: linear-gradient(90deg, #f56c6c, #cf1322); }
.b-nums {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #64748b;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 3px;
}
.d-checked { background: #52c41a; }
.d-pending { background: #e6a23c; }
.d-rejected { background: #f56c6c; }
.legend {
  display: flex;
  gap: 18px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed #e6ebf4;
  font-size: 12.5px;
  color: #64748b;
}

.status-row {
  display: grid;
  grid-template-columns: 86px minmax(0, 1fr) 70px 92px;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  font-size: 12.5px;
}
.status-pill-mini {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: #f1f5f9;
  color: #475569;
  white-space: nowrap;
}
.status-pill-mini[data-status='进行中'] { background: #ecf5ff; color: #1d6fe0; }
.status-pill-mini[data-status='已完工'] { background: #f0f9eb; color: #529b2e; }
.status-pill-mini[data-status='待验收'] { background: #fdf6ec; color: #b88230; }
.status-track {
  height: 12px;
  background: #f1f5f9;
  border-radius: 6px;
  overflow: hidden;
}
.status-bar {
  height: 100%;
  border-radius: 6px;
  transition: width 0.4s ease;
  background: #94a3b8;
}
.status-bar[data-status='未开工'] { background: linear-gradient(90deg, #cbd5e1, #94a3b8); }
.status-bar[data-status='进行中'] { background: linear-gradient(90deg, #66b1ff, #2f7cf6); }
.status-bar[data-status='已完工'] { background: linear-gradient(90deg, #95d475, #52c41a); }
.status-bar[data-status='待验收'] { background: linear-gradient(90deg, #f3d19e, #e6a23c); }
.status-count {
  text-align: right;
  font-weight: 600;
  color: #334155;
  font-variant-numeric: tabular-nums;
}
.status-budget {
  text-align: right;
  color: #94a3b8;
  font-size: 12px;
}
.act-timeline {
  padding: 4px 4px 0 8px;
  max-height: 420px;
  overflow-y: auto;
}
.act-text {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}
.act-operator {
  font-weight: 600;
  color: #0f274d;
}
.act-desc {
  color: #475569;
}
.act-reason {
  margin-top: 4px;
  font-size: 12px;
  color: #c0392b;
  background: #fde2e2;
  padding: 4px 8px;
  border-radius: 6px;
  line-height: 1.5;
}
@media (max-width: 1280px) {
  .kpi-grid { grid-template-columns: repeat(2, 1fr); }
  .ov-grid { grid-template-columns: 1fr; }
}
</style>
