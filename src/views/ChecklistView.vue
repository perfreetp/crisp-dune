<template>
  <div class="check-page">
    <!-- 页头 -->
    <div class="page-head">
      <div class="page-head-text">
        <h2>改造项清单核对</h2>
        <p>共 {{ total.toLocaleString('zh-CN') }} 行改造项 · 虚拟滚动 + 冻结楼栋/单元列 · 框选批量改状态/计划日 · 支持 Excel 整块粘贴</p>
      </div>
      <div class="page-head-actions">
        <span class="svc-status" :class="{ ok: svcOk }">
          <i class="svc-dot"></i>{{ svcOk ? '本地模拟服务已连接' : '模拟服务未连接' }}
        </span>
        <el-button :icon="Refresh" @click="reload">刷新数据</el-button>
      </div>
    </div>

    <!-- 筛选栏 -->
    <el-card class="filter-card" shadow="never">
      <div class="filter-bar">
        <el-select v-model="filters.building" placeholder="全部楼栋" clearable style="width: 120px" @change="onFilterChange">
          <el-option v-for="b in BUILDINGS" :key="b" :label="b" :value="b" />
        </el-select>
        <el-select
          v-model="filters.unit"
          placeholder="全部单元"
          clearable
          :disabled="!filters.building"
          style="width: 110px"
          @change="onFilterChange"
        >
          <el-option v-for="u in unitOptions" :key="u" :label="u" :value="u" />
        </el-select>
        <el-select v-model="filters.type" placeholder="全部改造类型" clearable filterable style="width: 150px" @change="onFilterChange">
          <el-option v-for="t in RENOVATION_TYPES" :key="t" :label="t" :value="t" />
        </el-select>
        <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 120px" @change="onFilterChange">
          <el-option v-for="s in ITEM_STATUSES" :key="s" :label="s" :value="s" />
        </el-select>
        <el-input
          v-model="filters.keyword"
          placeholder="搜索编号 / 规格 / 楼栋"
          clearable
          style="width: 220px"
          :prefix-icon="Search"
          @input="onKeywordInput"
          @clear="reload"
        />
        <el-button @click="resetFilters">重置筛选</el-button>
        <div class="filter-tip">
          <el-icon><InfoFilled /></el-icon>
          提示：在「当前状态」或「计划开工日」列按住鼠标拖选矩形，即可批量修改；复制 Excel 区域后直接 Ctrl+V 粘贴到选区
        </div>
      </div>
    </el-card>

    <!-- 顶部暂存摘要条 -->
    <div class="summary-bar" :class="{ 'has-draft': checkStore.stagingCount > 0 }">
      <div class="summary-main">
        <div class="pending-num">
          <span class="num">{{ checkStore.stagingCount }}</span>
          <span class="num-label">条待提交改动</span>
        </div>
        <div class="summary-chips">
          <template v-if="fieldChips.length">
            <el-tag v-for="chip in fieldChips" :key="chip.field" :type="chip.tone" effect="light" round size="small">
              {{ chip.label }} × {{ chip.count }}
            </el-tag>
          </template>
          <span v-else class="summary-empty">暂无改动 —— 双击单元格编辑、框选批量改、或粘贴 Excel 区域</span>
          <el-tag v-if="checkStore.pasteErrorCount" type="warning" effect="dark" round size="small" class="ml-6">
            {{ checkStore.pasteErrorCount }} 格粘贴格式问题（标黄）
          </el-tag>
          <el-tag v-if="checkStore.serverErrorCount" type="danger" effect="dark" round size="small" class="ml-6">
            {{ checkStore.serverErrorCount }} 条服务端校验失败（标红）
          </el-tag>
        </div>
      </div>
      <div class="summary-actions">
        <el-badge :value="checkStore.stagingCount + checkStore.pasteErrorCount" :hidden="checkStore.stagingCount + checkStore.pasteErrorCount === 0" :max="999">
          <el-button @click="drawerVisible = true">暂存明细 / 校验问题</el-button>
        </el-badge>
        <el-button :disabled="checkStore.stagingCount === 0" @click="onClearAll">清空暂存</el-button>
        <el-button type="primary" size="large" :icon="Upload" :loading="submitting" :disabled="checkStore.stagingCount === 0" @click="onSubmit">
          统一提交（{{ checkStore.stagingCount }}）
        </el-button>
      </div>
    </div>

    <!-- 虚拟网格 -->
    <div class="grid-card">
      <VirtualGrid
        ref="gridRef"
        :rows="rows"
        :has-more="hasMore"
        :loading-more="loadingMore"
        :ensure-loaded="ensureLoaded"
        @load-more="loadMore"
      />
      <div class="grid-footer">
        <span>
          已加载 <b>{{ rows.length.toLocaleString('zh-CN') }}</b> / {{ total.toLocaleString('zh-CN') }} 行
          <template v-if="filters.building || filters.type || filters.status || filters.keyword">（当前为筛选结果）</template>
        </span>
        <span class="footer-right">
          <el-icon v-if="loadingMore" class="is-loading"><Loading /></el-icon>
          <span v-if="loadingMore">正在从服务端拉取第 {{ page + 1 }} 页（每页 {{ PAGE_SIZE }} 行）…</span>
          <span v-else-if="!hasMore">已全部加载</span>
          <span v-else>滚动到底部自动分页加载</span>
        </span>
      </div>
    </div>

    <!-- 暂存明细抽屉 -->
    <el-drawer v-model="drawerVisible" title="本地暂存区与校验问题" size="620px" direction="rtl">
      <el-tabs v-model="drawerTab">
        <el-tab-pane :label="`待提交改动 (${checkStore.stagingCount})`" name="changes">
          <div v-if="!checkStore.stagingList.length" class="drawer-empty">
            <el-icon :size="40"><DocumentRemove /></el-icon>
            <p>暂存区为空</p>
            <p class="muted">所有编辑、框选批量修改和合法粘贴都会先保存在本地</p>
          </div>
          <div v-for="s in checkStore.stagingList" :key="s.key" class="change-card" :class="{ 'is-error': !!s.serverError }">
            <div class="change-head">
              <span class="loc">{{ s.building }} {{ s.unit }} · {{ FIELD_LABELS[s.field] }}</span>
              <el-tag size="small" :type="sourceTag(s.source)" effect="plain">{{ sourceLabel(s.source) }}</el-tag>
            </div>
            <div class="change-diff">
              <span class="old-val">{{ displayVal(s.field, s.oldValue) }}</span>
              <el-icon><Right /></el-icon>
              <span class="new-val">{{ displayVal(s.field, s.newValue) }}</span>
            </div>
            <div v-if="s.serverError" class="server-reason">
              <el-icon><CircleCloseFilled /></el-icon>
              <span>服务端校验未通过：{{ s.serverError.reason }}</span>
            </div>
            <div class="change-meta">
              <span>{{ s.itemId }} · {{ fmtDateTime(s.at) }}</span>
              <span class="change-ops">
                <el-button link type="primary" size="small" @click="locate(s.itemId, s.field)">定位</el-button>
                <el-button link type="danger" size="small" @click="checkStore.discardStaging(s.key)">撤销该格</el-button>
              </span>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane :label="`粘贴格式问题 (${checkStore.pasteErrorCount})`" name="paste">
          <div v-if="!checkStore.pasteErrorList.length" class="drawer-empty">
            <el-icon :size="40"><CircleCheck /></el-icon>
            <p>没有粘贴校验问题</p>
            <p class="muted">从 Excel 粘贴时，格式不合法的单元格会标黄并在此列出原因</p>
          </div>
          <div v-for="e in checkStore.pasteErrorList" :key="e.key" class="paste-card">
            <div class="change-head">
              <span class="loc">{{ e.building }} {{ e.unit }} · {{ FIELD_LABELS[e.field] }}</span>
              <el-tag size="small" type="warning" effect="dark">格式不合法</el-tag>
            </div>
            <div class="paste-raw">粘贴内容：<code>{{ e.raw || '（空）' }}</code></div>
            <div class="paste-reason"><el-icon><WarningFilled /></el-icon>{{ e.reason }}</div>
            <div class="change-meta">
              <span>{{ e.itemId }} · {{ fmtDateTime(e.at) }}</span>
              <span class="change-ops">
                <el-button link type="primary" size="small" @click="locate(e.itemId, e.field)">定位标黄格</el-button>
                <el-button link type="danger" size="small" @click="checkStore.removePasteError(e.key)">移除记录</el-button>
              </span>
            </div>
          </div>
          <div v-if="checkStore.pasteErrorList.length" class="drawer-foot">
            <el-button size="small" @click="checkStore.clearPasteErrors()">清空问题记录</el-button>
            <span class="muted">定位后可直接双击该格重新输入合法值，黄标会自动消除</span>
          </div>
        </el-tab-pane>
      </el-tabs>

      <template #footer>
        <div class="drawer-footer">
          <span class="muted">改动仅保存在本浏览器本地，提交后才会发送到模拟服务</span>
          <el-button type="primary" :icon="Upload" :loading="submitting" :disabled="checkStore.stagingCount === 0" @click="onSubmit">
            统一提交 {{ checkStore.stagingCount }} 条
          </el-button>
        </div>
      </template>
    </el-drawer>

    <!-- 提交结果弹窗 -->
    <el-dialog v-model="resultVisible" title="统一提交结果（服务端逐条校验）" width="640px" :close-on-click-modal="false">
      <template v-if="submitResult">
        <div class="result-hero" :class="submitResult.rejectedCount ? 'has-fail' : 'all-ok'">
          <el-icon :size="40">
            <CircleCheckFilled v-if="!submitResult.rejectedCount" />
            <WarningFilled v-else />
          </el-icon>
          <div>
            <p class="result-title">
              受理成功 {{ submitResult.acceptedCount }} 条
              <template v-if="submitResult.rejectedCount">，{{ submitResult.rejectedCount }} 条未通过校验</template>
            </p>
            <p v-if="submitResult.orderId" class="result-sub">
              已生成批量变更单 <b>{{ submitResult.orderId }}</b>，状态：待设计复核团队复核
            </p>
            <p v-else class="result-sub">没有可受理的改动</p>
          </div>
        </div>

        <div v-if="failedDetails.length" class="fail-list">
          <div class="fail-list-title">未通过条目（已留在暂存区并在网格中标红）：</div>
          <div v-for="(f, i) in failedDetails" :key="i" class="fail-item">
            <div class="fail-loc">
              {{ f.itemId }} · {{ FIELD_LABELS[f.field] }}
              <span v-if="stagingOf(f.clientKey)" class="fail-build">
                （{{ stagingOf(f.clientKey).building }} {{ stagingOf(f.clientKey).unit }}）
              </span>
            </div>
            <div class="fail-reason">{{ f.reason }}</div>
            <el-button link type="primary" size="small" @click="resultVisible = false; drawerVisible = true; drawerTab = 'changes'">
              去暂存区修改
            </el-button>
          </div>
        </div>

        <div v-else class="all-pass-note">
          <el-icon><CircleCheck /></el-icon>
          全部条目通过服务端校验，可前往复核工作台跟踪复核结论。
        </div>
      </template>
      <template #footer>
        <el-button @click="resultVisible = false">留在清单页</el-button>
        <el-button type="primary" @click="goReview">前往复核工作台</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, shallowRef, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Refresh, Search, Upload, InfoFilled, Loading, DocumentRemove, CircleCheck,
  Right, CircleCloseFilled, WarningFilled, CircleCheckFilled,
} from '@element-plus/icons-vue'
import VirtualGrid from '../components/VirtualGrid.vue'
import { api } from '../api/client.js'
import { useCheckStore } from '../store/check.js'
import { useSessionStore } from '../store/session.js'
import { BUILDINGS, RENOVATION_TYPES, ITEM_STATUSES, FIELD_LABELS, unitsOfBuilding } from '../../shared/schema.js'
import { fmtDateTime, formatBudget } from '../utils/format.js'

const router = useRouter()
const checkStore = useCheckStore()
const session = useSessionStore()

const PAGE_SIZE = 500

const gridRef = ref(null)
const rows = shallowRef([])
const total = ref(0)
const page = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const svcOk = ref(false)

const filters = reactive({ building: '', unit: '', type: '', status: '', keyword: '' })
const unitOptions = computed(() => (filters.building ? Array.from({ length: unitsOfBuilding(filters.building) }, (_, i) => `${i + 1}单元`) : []))
const hasMore = computed(() => rows.value.length < total.value)

const drawerVisible = ref(false)
const drawerTab = ref('changes')
const submitting = ref(false)
const resultVisible = ref(false)
const submitResult = ref(null)

let keywordTimer = null

const fieldChips = computed(() =>
  Object.entries(checkStore.fieldSummary).map(([field, count]) => ({
    field,
    label: FIELD_LABELS[field] || field,
    count,
    tone: field === 'status' ? 'primary' : field === 'plannedStart' ? 'warning' : 'info',
  })),
)

const failedDetails = computed(() => (submitResult.value?.results || []).filter((r) => !r.ok))

function cleanFilters() {
  return {
    building: filters.building,
    unit: filters.unit,
    type: filters.type,
    status: filters.status,
    keyword: filters.keyword.trim(),
  }
}

async function loadFirst() {
  loading.value = true
  try {
    const data = await api.fetchItems({ page: 1, pageSize: PAGE_SIZE, ...cleanFilters() })
    rows.value = data.list
    total.value = data.total
    page.value = 1
    gridRef.value?.clearSelection?.()
  } catch (e) {
    ElMessage.error(`清单加载失败：${e.message}（请确认模拟服务已启动，npm run dev 会自动启动）`)
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  if (loadingMore.value || !hasMore.value || loading.value) return
  loadingMore.value = true
  try {
    const next = page.value + 1
    const data = await api.fetchItems({ page: next, pageSize: PAGE_SIZE, ...cleanFilters() })
    rows.value = [...rows.value, ...data.list]
    page.value = next
  } catch (e) {
    ElMessage.error(`分页加载失败：${e.message}`)
  } finally {
    loadingMore.value = false
  }
}

/** 粘贴块超出已加载范围时，由网格调用，按页续拉直到覆盖目标行 */
async function ensureLoaded(targetIndex) {
  let guard = 0
  while (rows.value.length <= targetIndex && hasMore.value && guard < 40) {
    await loadMore()
    guard++
  }
}

function onFilterChange() {
  filters.unit = ''
  loadFirst()
}
function onKeywordInput() {
  clearTimeout(keywordTimer)
  keywordTimer = setTimeout(() => loadFirst(), 350)
}
function resetFilters() {
  Object.assign(filters, { building: '', unit: '', type: '', status: '', keyword: '' })
  loadFirst()
}
function reload() {
  loadFirst()
  refreshOrders()
}

async function refreshOrders() {
  try {
    const data = await api.orders()
    checkStore.reconcileOrders(data.orders)
  } catch {
    /* 对账失败不阻塞 */
  }
}

async function checkHealth() {
  try {
    await api.health()
    svcOk.value = true
  } catch {
    svcOk.value = false
  }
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
function stagingOf(key) {
  return checkStore.staging[key]
}

async function locate(itemId, field) {
  drawerVisible.value = false
  await new Promise((r) => setTimeout(r, 60))
  const ok = await gridRef.value?.reveal({ itemId, field })
  if (!ok) ElMessage.info('该行未在当前已加载页中，请调整筛选或滚动加载后重试')
}

async function onClearAll() {
  try {
    await ElMessageBox.confirm('将清空全部本地待提交改动和粘贴问题记录（已提交进入复核的单据不受影响），是否继续？', '清空暂存', {
      type: 'warning',
      confirmButtonText: '清空',
      cancelButtonText: '取消',
    })
    checkStore.clearStaging()
    ElMessage.success('暂存区已清空')
  } catch {
    /* canceled */
  }
}

async function onSubmit() {
  const changes = checkStore.buildSubmitChanges()
  if (!changes.length) {
    ElMessage.info('暂存区没有可提交的改动')
    return
  }
  submitting.value = true
  try {
    const res = await api.submitChanges({
      operator: session.operator,
      changes,
      title: `街道项目办清单核对 ${fmtDateTime(new Date().toISOString())}`,
    })
    checkStore.applySubmitResult(res)
    submitResult.value = res
    resultVisible.value = true
    refreshOrders()
    if (res.acceptedCount > 0) {
      ElMessage.success(`已提交 ${res.acceptedCount} 条，生成变更单 ${res.orderId}`)
    }
    if (res.rejectedCount > 0) {
      ElMessage.warning(`${res.rejectedCount} 条未通过服务端校验，已留在暂存区标红`)
    }
  } catch (e) {
    ElMessage.error(`统一提交失败：${e.message}`)
    checkHealth()
  } finally {
    submitting.value = false
  }
}

function goReview() {
  resultVisible.value = false
  router.push('/review')
}

onMounted(async () => {
  await Promise.all([checkHealth(), loadFirst()])
  refreshOrders()
})

onBeforeUnmount(() => clearTimeout(keywordTimer))
</script>

<style scoped>
.check-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 18px 12px;
  min-height: 0;
  box-sizing: border-box;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}
.page-head-text h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #0f274d;
  letter-spacing: 0.5px;
}
.page-head-text p {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.page-head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.svc-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #909399;
  background: #f4f4f5;
  padding: 5px 10px;
  border-radius: 999px;
  white-space: nowrap;
}
.svc-status.ok {
  color: #2f8f46;
  background: #ebf7ee;
}
.svc-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #c0c4cc;
}
.svc-status.ok .svc-dot {
  background: #34a853;
  box-shadow: 0 0 0 3px rgba(52, 168, 83, 0.18);
}
.filter-card {
  flex-shrink: 0;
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
.filter-tip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #9a6b00;
  background: #fff8e6;
  border: 1px solid #f5e3b3;
  padding: 6px 10px;
  border-radius: 6px;
  flex: 1;
  min-width: 280px;
  line-height: 1.5;
}
.summary-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 16px;
  background: linear-gradient(90deg, #f3f7ff 0%, #ffffff 60%);
  border: 1px solid #d8e4fb;
  border-radius: 10px;
  transition: box-shadow 0.2s;
}
.summary-bar.has-draft {
  box-shadow: 0 4px 16px rgba(47, 124, 246, 0.12);
  border-color: #b9d0fa;
}
.summary-main {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  flex: 1;
}
.pending-num {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-shrink: 0;
}
.pending-num .num {
  font-size: 30px;
  font-weight: 800;
  color: #1d4ed8;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.pending-num .num-label {
  font-size: 13px;
  color: #475569;
  white-space: nowrap;
}
.summary-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.summary-empty {
  font-size: 12.5px;
  color: #94a3b8;
}
.ml-6 {
  margin-left: 2px;
}
.summary-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.grid-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.grid-card > :first-child {
  flex: 1;
  min-height: 0;
}
.grid-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 12px 0;
  font-size: 12px;
  color: #64748b;
}
.grid-footer b {
  color: #1d4ed8;
  font-variant-numeric: tabular-nums;
}
.footer-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* 抽屉 */
.drawer-empty {
  text-align: center;
  padding: 48px 20px;
  color: #94a3b8;
}
.drawer-empty p {
  margin: 10px 0 0;
}
.muted {
  color: #94a3b8;
  font-size: 12px;
}
.change-card,
.paste-card {
  border: 1px solid #e6eaf2;
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 10px;
  background: #fff;
}
.change-card.is-error {
  border-color: #f5b5b7;
  background: #fff7f7;
}
.change-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.loc {
  font-weight: 600;
  font-size: 13.5px;
  color: #0f274d;
}
.change-diff {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  flex-wrap: wrap;
}
.old-val {
  color: #94a3b8;
  text-decoration: line-through;
  background: #f5f7fa;
  padding: 2px 8px;
  border-radius: 6px;
  word-break: break-all;
}
.new-val {
  color: #1d4ed8;
  font-weight: 600;
  background: #ecf5ff;
  padding: 2px 8px;
  border-radius: 6px;
  word-break: break-all;
}
.server-reason {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  padding: 7px 9px;
  background: #fde2e2;
  color: #c0392b;
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.5;
}
.paste-raw {
  font-size: 12.5px;
  color: #475569;
  margin-bottom: 6px;
}
.paste-raw code {
  background: #f5f7fa;
  padding: 2px 6px;
  border-radius: 4px;
  color: #b45309;
}
.paste-reason {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 7px 9px;
  background: #fff3cd;
  color: #9a6b00;
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.5;
}
.change-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
  font-size: 11.5px;
  color: #94a3b8;
}
.change-ops {
  display: inline-flex;
  gap: 4px;
}
.drawer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
}
.drawer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

/* 结果弹窗 */
.result-hero {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border-radius: 10px;
  margin-bottom: 14px;
}
.result-hero.all-ok {
  background: #ebf7ee;
  color: #2f8f46;
}
.result-hero.has-fail {
  background: #fff7e6;
  color: #d48806;
}
.result-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
}
.result-sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: #475569;
}
.fail-list {
  max-height: 320px;
  overflow-y: auto;
}
.fail-list-title {
  font-size: 13px;
  font-weight: 600;
  color: #c0392b;
  margin-bottom: 8px;
}
.fail-item {
  border: 1px solid #f5c6c8;
  background: #fff7f7;
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
}
.fail-loc {
  font-size: 13px;
  font-weight: 600;
  color: #0f274d;
}
.fail-build {
  font-weight: 400;
  color: #64748b;
}
.fail-reason {
  font-size: 12.5px;
  color: #c0392b;
  margin: 4px 0 2px;
  line-height: 1.5;
}
.all-pass-note {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #2f8f46;
  font-size: 13.5px;
  background: #ebf7ee;
  padding: 12px;
  border-radius: 8px;
}
@media (max-width: 1100px) {
  .summary-bar { flex-direction: column; align-items: stretch; }
  .summary-actions { justify-content: flex-end; }
}
</style>
