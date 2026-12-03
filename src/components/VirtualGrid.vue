<template>
  <div ref="rootRef" class="vg-root">
    <div
      ref="viewportRef"
      class="vg-viewport"
      tabindex="0"
      @scroll="onScroll"
      @mousedown="onMouseDown"
      @mouseover="onMouseOver"
      @paste="onPaste"
      @keydown="onKeyDown"
    >
      <div class="vg-canvas" :style="{ width: canvasWidth + 'px' }">
        <!-- 表头：sticky 置顶 -->
        <div class="vg-header" :style="{ height: HEADER_H + 'px' }">
          <div class="vg-row header-row" :style="{ width: canvasWidth + 'px', height: HEADER_H + 'px' }">
            <div
              v-for="(col, ci) in columns"
              :key="col.key"
              class="vg-cell vg-header-cell"
              :class="{ frozen: col.frozen }"
              :style="headerCellStyle(col, ci)"
            >
              <span class="header-title">{{ col.title }}</span>
              <span v-if="col.key === 'status'" class="header-hint">双击编辑</span>
            </div>
            <div class="vg-header-cell vg-filler" :style="{ width: fillerWidth + 'px', minWidth: fillerWidth + 'px' }"></div>
          </div>
        </div>

        <!-- 顶部虚拟占位 -->
        <div :style="{ height: startIdx * ROW_H + 'px' }"></div>

        <!-- 可视行 -->
        <div
          v-for="ve in visibleRows"
          :key="ve.row.id"
          class="vg-row body-row"
          :style="{ width: canvasWidth + 'px', height: ROW_H + 'px' }"
        >
          <div
            v-for="(col, ci) in columns"
            :key="col.key"
            class="vg-cell body-cell"
            :class="cellClasses(ve.row, col, ve.index, ci)"
            :style="cellStyle(ve.row, col, ci, ve.index)"
            data-cell="1"
            :data-r="ve.index"
            :data-c="ci"
            :title="markOf(ve.row, col).reason || ''"
            @dblclick="onCellDblClick($event, ve.row, col, ve.index, ci)"
          >
            <CellEditor
              v-if="editing && editing.key === cellKey(ve.row, col)"
              :col="col"
              :initial="editing.initial"
              @commit="commitEdit"
              @cancel="cancelEdit"
            />
            <template v-else>
              <span class="cell-text" :class="textAlignClass(col)">
                <span v-if="col.key === 'status'" class="status-pill" :data-status="String(displayOf(ve.row, col))">
                  <i class="status-dot"></i>{{ displayOf(ve.row, col) }}
                </span>
                <span v-else :class="{ 'num-text': col.align === 'right', 'seq-text': col.isSeq }">
                  {{ col.isSeq ? ve.index + 1 : cellText(ve.row, col) }}
                </span>
              </span>
              <el-icon v-if="markOf(ve.row, col).tone === 'paste-error'" class="mark-icon mark-yellow">
                <WarningFilled />
              </el-icon>
              <el-icon
                v-else-if="markOf(ve.row, col).tone === 'server-error' || markOf(ve.row, col).tone === 'sent-rejected'"
                class="mark-icon mark-red"
              >
                <CircleCloseFilled />
              </el-icon>
              <el-icon v-else-if="markOf(ve.row, col).tone === 'sent-pending'" class="mark-icon mark-amber">
                <Clock />
              </el-icon>
            </template>
          </div>
          <div class="vg-cell body-cell vg-filler" :style="{ width: fillerWidth + 'px', minWidth: fillerWidth + 'px' }"></div>
        </div>

        <!-- 底部虚拟占位 -->
        <div :style="{ height: Math.max(0, rows.length - endIdx) * ROW_H + 'px' }"></div>
      </div>

      <!-- 框选批量操作浮条（fixed 定位，跟随选区；行内编辑时隐藏避免遮挡） -->
      <!-- @mousedown.stop：浮条虽 fixed 但 DOM 在视口内，阻止冒泡到网格的选区委托，避免点按钮时清空选区 -->
      <div
        v-if="range && barPos && !editing"
        ref="barRef"
        class="vg-batch-bar"
        :style="{ left: barPos.left + 'px', top: barPos.top + 'px' }"
        @mousedown.stop
      >
        <span class="bar-count">已选 {{ rangeRows }} 行 × {{ rangeCols }} 列</span>
        <el-dropdown trigger="click" placement="top-start" @command="onBatchStatus">
          <el-button size="small" type="primary" plain :disabled="!rangeIncludes('status')">
            批量改状态<el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="s in ITEM_STATUSES" :key="s" :command="s">
                <span class="opt-dot" :data-status="s"></span>{{ s }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-date-picker
          v-model="batchDate"
          type="date"
          size="small"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          placeholder="批量改计划日"
          :disabled="!rangeIncludes('plannedStart')"
          style="width: 158px"
          @change="onBatchDate"
        />
        <el-button size="small" text @click="clearSelection">清除框选</el-button>
        <span v-if="!rangeIncludes('status') && !rangeIncludes('plannedStart')" class="bar-hint">
          框选需包含「当前状态」或「计划开工日」列
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { WarningFilled, CircleCloseFilled, Clock, ArrowDown } from '@element-plus/icons-vue'
import CellEditor from './CellEditor.vue'
import { useCheckStore } from '../store/check.js'
import {
  COLUMNS,
  EDITABLE_FIELDS,
  ITEM_STATUSES,
  FIELD_LABELS,
  validateCell,
  formatCell,
  parseTsvBlock,
} from '../../shared/schema.js'

const props = defineProps({
  rows: { type: Array, required: true },
  /** 粘贴块超出已加载页时，由父组件按索引续拉服务端分页 */
  ensureLoaded: { type: Function, default: null },
  hasMore: { type: Boolean, default: false },
  loadingMore: { type: Boolean, default: false },
})
const emit = defineEmits(['load-more'])

const checkStore = useCheckStore()

const ROW_H = 42
const HEADER_H = 46
const OVERSCAN = 12
const columns = COLUMNS

const rootRef = ref(null)
const viewportRef = ref(null)
const barRef = ref(null)

const scrollTop = ref(0)
const scrollLeft = ref(0)
const viewH = ref(600)
const viewW = ref(1200)
let scrollRaf = 0
let barRaf = 0
let resizeObs = null

/* ---------- 列几何 ---------- */
const colLeft = computed(() => {
  const arr = []
  let x = 0
  for (const c of columns) {
    arr.push(x)
    x += c.width
  }
  return arr
})
const totalWidth = computed(() => columns.reduce((s, c) => s + c.width, 0))
/** 宽屏时用尾部填充列撑满视口；窄屏时画布等于列宽并横向滚动 */
const canvasWidth = computed(() => Math.max(totalWidth.value, viewW.value))
const fillerWidth = computed(() => Math.max(0, canvasWidth.value - totalWidth.value))

function headerCellStyle(col, ci) {
  const style = { width: col.width + 'px', minWidth: col.width + 'px' }
  if (col.frozen) {
    style.position = 'sticky'
    style.left = colLeft.value[ci] + 'px'
    style.zIndex = 32
  }
  if (col.align === 'right') style.justifyContent = 'flex-end'
  if (col.align === 'center') style.justifyContent = 'center'
  return style
}

function cellStyle(row, col, ci, r) {
  const style = { width: col.width + 'px', minWidth: col.width + 'px' }
  if (col.frozen) {
    style.position = 'sticky'
    style.left = colLeft.value[ci] + 'px'
    style.zIndex = 10
  }
  const rg = range.value
  if (rg && r >= rg.r0 && r <= rg.r1 && ci >= rg.c0 && ci <= rg.c1) {
    const shadows = ['inset 0 0 0 999px rgba(64,158,255,0.10)']
    if (r === rg.r0) shadows.push('inset 0 2px 0 #2f7cf6')
    if (r === rg.r1) shadows.push('inset 0 -2px 0 #2f7cf6')
    if (ci === rg.c0) shadows.push('inset 2px 0 0 #2f7cf6')
    if (ci === rg.c1) shadows.push('inset -2px 0 0 #2f7cf6')
    style.boxShadow = shadows.join(',')
    style.zIndex = col.frozen ? 12 : 11
  }
  if (flashKey.value === `${row.id}__${col.key}`) {
    style.outline = '2px solid #f56c6c'
    style.outlineOffset = '-2px'
    style.zIndex = 20
  }
  return style
}

function textAlignClass(col) {
  return col.align === 'right' ? 'ta-right' : col.align === 'center' ? 'ta-center' : 'ta-left'
}

/* ---------- 虚拟窗口 ---------- */
const startIdx = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW_H) - OVERSCAN))
const endIdx = computed(() =>
  Math.min(props.rows.length, Math.ceil((scrollTop.value + viewH.value) / ROW_H) + OVERSCAN),
)
const visibleRows = computed(() => {
  const out = []
  for (let i = startIdx.value; i < endIdx.value; i++) {
    out.push({ row: props.rows[i], index: i })
  }
  return out
})

function onScroll() {
  if (scrollRaf) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    const vp = viewportRef.value
    if (!vp) return
    scrollTop.value = vp.scrollTop
    scrollLeft.value = vp.scrollLeft
    scheduleBar()
    if (
      props.hasMore &&
      !props.loadingMore &&
      vp.scrollTop + vp.clientHeight > vp.scrollHeight - ROW_H * 8
    ) {
      emit('load-more')
    }
  })
}

/* ---------- 取值 / 标记 ---------- */
function cellKey(row, col) {
  return `${row.id}__${col.key}`
}
function displayOf(row, col) {
  return checkStore.displayValue(row, col.key)
}
function cellText(row, col) {
  return formatCell(col.key, displayOf(row, col), row)
}
function markOf(row, col) {
  if (col.isSeq) return { tone: 'none' }
  return checkStore.cellMark(row, col.key)
}
function cellClasses(row, col, r, ci) {
  const mark = markOf(row, col)
  const cls = ['body-cell', `align-${col.align || 'left'}`]
  if (col.frozen) cls.push('frozen')
  if (mark.tone !== 'none') cls.push(`tone-${mark.tone}`)
  const rg = range.value
  if (rg && r >= rg.r0 && r <= rg.r1 && ci >= rg.c0 && ci <= rg.c1) cls.push('in-range')
  if (editing.value && editing.value.key === cellKey(row, col)) cls.push('cell-editing')
  return cls
}

/* ---------- 框选 ---------- */
const selAnchor = ref(null)
const selFocus = ref(null)
const activeCell = ref(null)
const dragging = ref(false)
const barPos = ref(null)
const batchDate = ref(null)
const flashKey = ref(null)
let flashTimer = null

const range = computed(() => {
  if (!selAnchor.value || !selFocus.value) return null
  return {
    r0: Math.min(selAnchor.value.r, selFocus.value.r),
    r1: Math.max(selAnchor.value.r, selFocus.value.r),
    c0: Math.min(selAnchor.value.c, selFocus.value.c),
    c1: Math.max(selAnchor.value.c, selFocus.value.c),
  }
})
const rangeRows = computed(() => (range.value ? range.value.r1 - range.value.r0 + 1 : 0))
const rangeCols = computed(() => (range.value ? range.value.c1 - range.value.c0 + 1 : 0))

function rangeIncludes(field) {
  const ci = columns.findIndex((c) => c.key === field)
  return !!range.value && ci >= range.value.c0 && ci <= range.value.c1
}

function cellFromPointEl(el) {
  const cellEl = el?.closest?.('[data-cell]')
  if (!cellEl || !viewportRef.value?.contains(cellEl)) return null
  return { r: Number(cellEl.dataset.r), c: Number(cellEl.dataset.c), el: cellEl }
}

function onMouseDown(e) {
  if (e.button !== 0) return
  const cell = cellFromPointEl(e.target)
  if (!cell) {
    clearSelection()
    return
  }
  if (e.target.closest('.cell-editor')) return
  e.preventDefault()
  viewportRef.value?.focus({ preventScroll: true })
  selAnchor.value = { r: cell.r, c: cell.c }
  selFocus.value = { r: cell.r, c: cell.c }
  activeCell.value = { r: cell.r, c: cell.c }
  dragging.value = true
  nextTick(updateBarPos)
}

function onMouseOver(e) {
  if (!dragging.value) return
  const cell = cellFromPointEl(e.target)
  if (cell) selFocus.value = { r: cell.r, c: cell.c }
  scheduleBar()
}

function onWindowMouseMove(e) {
  if (!dragging.value) return
  const vp = viewportRef.value
  if (vp) {
    const rect = vp.getBoundingClientRect()
    const EDGE = 28
    const STEP = 18
    if (e.clientY < rect.top + EDGE) vp.scrollTop -= STEP
    else if (e.clientY > rect.bottom - EDGE) vp.scrollTop += STEP
    if (e.clientX < rect.left + EDGE) vp.scrollLeft -= STEP
    else if (e.clientX > rect.right - EDGE) vp.scrollLeft += STEP
  }
  const cell = cellFromPointEl(document.elementFromPoint(e.clientX, e.clientY))
  if (cell) {
    const f = selFocus.value
    if (!f || f.r !== cell.r || f.c !== cell.c) selFocus.value = { r: cell.r, c: cell.c }
  }
  scheduleBar()
}

function onWindowMouseUp() {
  if (dragging.value) {
    dragging.value = false
    nextTick(updateBarPos)
  }
}

function clearSelection() {
  selAnchor.value = null
  selFocus.value = null
  activeCell.value = null
  barPos.value = null
}

function queryCellEl(r, c) {
  return viewportRef.value?.querySelector(`[data-r="${r}"][data-c="${c}"]`)
}

function scheduleBar() {
  if (barRaf) return
  barRaf = requestAnimationFrame(() => {
    barRaf = 0
    updateBarPos()
  })
}

function updateBarPos() {
  const rg = range.value
  if (!rg) {
    barPos.value = null
    return
  }
  const tl = queryCellEl(rg.r0, rg.c0)
  const br = queryCellEl(rg.r1, rg.c1)
  const vp = viewportRef.value
  if (!tl || !br || !vp) return
  const a = tl.getBoundingClientRect()
  const b = br.getBoundingClientRect()
  const vr = vp.getBoundingClientRect()
  const barW = barRef.value?.offsetWidth || 430
  const barH = barRef.value?.offsetHeight || 46
  let left = b.right - barW + 10
  left = Math.min(Math.max(left, vr.left + 8), Math.max(vr.left + 8, vr.right - barW - 8))
  let top = a.top - barH - 10
  if (top < vr.top + 6) top = b.bottom + 10
  barPos.value = { left: Math.round(left), top: Math.round(top) }
}

/* ---------- 键盘 ---------- */
function onKeyDown(e) {
  if (e.target.closest('.cell-editor')) return
  const cur = activeCell.value || range.value && { r: range.value.r0, c: range.value.c0 }
  if (!cur) return
  const key = e.key
  const move = (dr, dc, extend) => {
    e.preventDefault()
    let r = Math.min(Math.max(0, cur.r + dr), props.rows.length - 1)
    let c = Math.min(Math.max(0, cur.c + dc), columns.length - 1)
    if (extend && selAnchor.value) {
      selFocus.value = { r, c }
    } else {
      selAnchor.value = { r, c }
      selFocus.value = { r, c }
    }
    activeCell.value = { r, c }
    nextTick(() => scrollCellIntoView(r, c))
  }
  if (key === 'ArrowUp') return move(-1, 0, e.shiftKey)
  if (key === 'ArrowDown') return move(1, 0, e.shiftKey)
  if (key === 'ArrowLeft') return move(0, -1, e.shiftKey)
  if (key === 'ArrowRight') return move(0, 1, e.shiftKey)
  if (key === 'Enter' || key === 'F2') {
    e.preventDefault()
    const row = props.rows[cur.r]
    const col = columns[cur.c]
    if (row && col) startEdit(row, col, cur.r, cur.c)
  }
  if (key === 'Escape') clearSelection()
}

function scrollCellIntoView(r, c) {
  const vp = viewportRef.value
  const el = queryCellEl(r, c)
  if (!vp || !el) return
  const er = el.getBoundingClientRect()
  const vr = vp.getBoundingClientRect()
  if (er.top < vr.top + HEADER_H) vp.scrollTop -= vr.top + HEADER_H - er.top + 6
  if (er.bottom > vr.bottom - 6) vp.scrollTop += er.bottom - vr.bottom + 6
  if (er.left < vr.left + 2) vp.scrollLeft -= vr.left - er.left + 6
  if (er.right > vr.right - 2) vp.scrollLeft += er.right - vr.right + 6
  scheduleBar()
}

/* ---------- 行内编辑 ---------- */
const editing = ref(null)

function onCellDblClick(e, row, col, r, c) {
  if (e.target.closest('.cell-editor')) return
  startEdit(row, col, r, c)
}

function startEdit(row, col, r, c) {
  if (col.isSeq || !EDITABLE_FIELDS.includes(col.key)) return
  if (editing.value) return
  editing.value = { key: cellKey(row, col), row, col, r, c, initial: checkStore.displayValue(row, col.key) }
}

function commitEdit(value) {
  const ed = editing.value
  if (!ed) return
  checkStore.stageCell(ed.row, ed.col.key, value, 'edit')
  editing.value = null
}

function cancelEdit() {
  editing.value = null
}

/* ---------- 框选批量改状态 / 计划日 ---------- */
function applyBatch(field, value) {
  const rg = range.value
  if (!rg) return
  const ci = columns.findIndex((c) => c.key === field)
  if (ci < rg.c0 || ci > rg.c1) {
    ElMessage.warning(`框选区域未包含「${FIELD_LABELS[field]}」列，请先在该列上拖选矩形区域`)
    return
  }
  const res = validateCell(field, value)
  if (!res.ok) {
    ElMessage.error(res.reason)
    return
  }
  let n = 0
  for (let r = rg.r0; r <= rg.r1; r++) {
    const row = props.rows[r]
    if (!row) continue
    checkStore.stageCell(row, field, res.value, 'batch')
    n++
  }
  ElMessage.success(`已批量暂存 ${n} 个「${FIELD_LABELS[field]}」单元格 → ${res.value}，可在顶部查看待提交条数`)
  nextTick(updateBarPos)
}

function onBatchStatus(cmd) {
  applyBatch('status', cmd)
}
function onBatchDate(val) {
  if (!val) return
  applyBatch('plannedStart', val)
  batchDate.value = null
}

/* ---------- Excel 块粘贴：逐格校验 ---------- */
async function onPaste(e) {
  if (e.target.closest('.cell-editor')) return // 编辑器内粘贴走原生
  const text = e.clipboardData?.getData('text/plain')
  if (text == null) return
  e.preventDefault()
  const block = parseTsvBlock(text)
  if (!block.length) return

  const rg = range.value
  const anchor = rg ? { r: rg.r0, c: rg.c0 } : activeCell.value
  if (!anchor) {
    ElMessage.warning('请先单击或拖选一个起始单元格，再粘贴 Excel 区域')
    return
  }

  const startR = anchor.r
  const startC = anchor.c
  if (props.ensureLoaded && startR + block.length > props.rows.length) {
    try {
      await props.ensureLoaded(startR + block.length)
    } catch {
      /* 父组件会提示 */
    }
  }

  let written = 0
  let unchanged = 0
  let invalid = 0
  let overflow = 0
  let maxR = startR
  let maxC = startC
  const colCount = Math.max(...block.map((l) => l.length))

  block.forEach((line, i) => {
    const r = startR + i
    if (r >= props.rows.length) {
      overflow += line.length
      return
    }
    maxR = Math.max(maxR, r)
    const row = props.rows[r]
    line.forEach((raw, j) => {
      const c = startC + j
      const col = columns[c]
      if (!col || col.isSeq || !EDITABLE_FIELDS.includes(col.key)) {
        overflow++
        return
      }
      maxC = Math.max(maxC, c)
      const res = validateCell(col.key, raw, row)
      if (!res.ok) {
        invalid++
        checkStore.addPasteError({ item: row, field: col.key, raw, reason: res.reason })
        return
      }
      const before = checkStore.displayValue(row, col.key)
      checkStore.stageCell(row, col.key, res.value, 'paste')
      if (String(before) === String(res.value)) unchanged++
      else written++
    })
  })

  // 选区落在粘贴块上，便于继续批量操作
  selAnchor.value = { r: startR, c: startC }
  selFocus.value = { r: maxR, c: maxC }
  activeCell.value = { r: startR, c: startC }
  nextTick(updateBarPos)

  const sizeText = `${block.length} 行 × ${colCount} 列`
  if (invalid > 0) {
    ElMessage.warning(`已粘贴 ${sizeText}：写入 ${written} 格；${invalid} 格格式不合法已单独标黄，原因见单元格提示或顶部「校验问题」`)
  } else {
    ElMessage.success(`已粘贴 ${sizeText}：新增/更新 ${written} 格${unchanged ? `，${unchanged} 格与原值一致` : ''}，改动已暂存到本地`)
  }
  if (overflow > 0) ElMessage.info(`${overflow} 个单元格超出清单列范围或总行数，已跳过`)
}

/* ---------- 对外：定位某格（暂存抽屉“定位”） ---------- */
async function reveal({ itemId, field }) {
  const r = props.rows.findIndex((row) => row.id === itemId)
  if (r < 0) {
    ElMessage.warning('该行不在当前已加载数据中，请先清除筛选或等待分页加载')
    return false
  }
  const c = columns.findIndex((col) => col.key === field)
  activeCell.value = { r, c }
  selAnchor.value = { r, c }
  selFocus.value = { r, c }
  await nextTick()
  const el = queryCellEl(r, c)
  el?.scrollIntoView({ block: 'center', inline: 'nearest' })
  flashKey.value = `${itemId}__${field}`
  if (flashTimer) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flashKey.value = null
  }, 2200)
  updateBarPos()
  return true
}

defineExpose({ reveal, clearSelection })

/* ---------- 生命周期 ---------- */
function onResize() {
  const vp = viewportRef.value
  if (vp) {
    viewH.value = vp.clientHeight
    viewW.value = vp.clientWidth
  }
  updateBarPos()
}

onMounted(() => {
  const vp = viewportRef.value
  viewH.value = vp.clientHeight
  viewW.value = vp.clientWidth
  window.addEventListener('mousemove', onWindowMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
  window.addEventListener('resize', onResize)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(onResize)
    resizeObs.observe(vp)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('mousemove', onWindowMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('resize', onResize)
  resizeObs?.disconnect()
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
  if (barRaf) cancelAnimationFrame(barRaf)
  if (flashTimer) clearTimeout(flashTimer)
})

watch(
  () => props.rows,
  () => {
    const rg = range.value
    if (rg && rg.r1 >= props.rows.length) clearSelection()
  },
)
</script>

<style scoped>
.vg-root {
  position: relative;
  height: 100%;
  min-height: 0;
}
.vg-viewport {
  position: absolute;
  inset: 0;
  overflow: auto;
  background: var(--vg-bg, #ffffff);
  outline: none;
  border: 1px solid var(--el-border-color, #dcdfe6);
  border-radius: 8px;
  scrollbar-width: thin;
  scrollbar-color: #c0c4cc transparent;
}
.vg-viewport::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}
.vg-viewport::-webkit-scrollbar-thumb {
  background: #c8ccd4;
  border-radius: 6px;
  border: 2px solid #fff;
}
.vg-viewport::-webkit-scrollbar-thumb:hover {
  background: #a8adb8;
}
.vg-viewport::-webkit-scrollbar-corner {
  background: #f5f7fa;
}
.vg-canvas {
  position: relative;
}
.vg-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: #f2f5fa;
}
.vg-row {
  display: flex;
  flex-direction: row;
}
.header-row {
  border-bottom: 1px solid #d8deea;
}
.vg-header-cell {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0 10px;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  background: #f2f5fa;
  border-right: 1px solid #e2e8f0;
  box-sizing: border-box;
  user-select: none;
  white-space: nowrap;
}
.header-title {
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-hint {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 400;
  color: #94a3b8;
}
.body-row {
  border-bottom: 1px solid #eef1f6;
}
.body-row:hover .body-cell {
  background: #f5f9ff;
}
.vg-cell {
  position: relative;
  display: flex;
  align-items: center;
  padding: 0 10px;
  font-size: 13px;
  color: #1f2937;
  background: #ffffff;
  border-right: 1px solid #f0f2f7;
  box-sizing: border-box;
  white-space: nowrap;
  user-select: none;
  cursor: cell;
}
.body-cell.frozen,
.vg-header-cell.frozen {
  box-shadow: 2px 0 4px -2px rgba(15, 23, 42, 0.12);
}
.body-cell.frozen {
  background: #ffffff;
}
.body-row:hover .body-cell.frozen {
  background: #f5f9ff;
}
.cell-text {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.cell-text > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ta-left { justify-content: flex-start; }
.ta-center { justify-content: center; }
.ta-right { justify-content: flex-end; width: 100%; }
.num-text {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: #0f3d8c;
}
.seq-text {
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
.align-right { justify-content: flex-end; }
.align-center { justify-content: center; }

/* 状态胶囊 */
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  background: #f1f5f9;
  color: #475569;
  border: 1px solid transparent;
}
.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}
.status-pill[data-status='未开工'] { background: #f1f5f9; color: #64748b; }
.status-pill[data-status='未开工'] .status-dot { background: #94a3b8; }
.status-pill[data-status='进行中'] { background: #ecf5ff; color: #1d6fe0; border-color: #d0e4ff; }
.status-pill[data-status='进行中'] .status-dot { background: #409eff; box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.15); }
.status-pill[data-status='已完工'] { background: #f0f9eb; color: #529b2e; border-color: #e1f3d8; }
.status-pill[data-status='已完工'] .status-dot { background: #67c23a; }
.status-pill[data-status='待验收'] { background: #fdf6ec; color: #b88230; border-color: #faecd8; }
.status-pill[data-status='待验收'] .status-dot { background: #e6a23c; }

/* 改动标记底色 */
.body-cell.tone-staged {
  background: #ecf5ff !important;
  box-shadow: inset 3px 0 0 #2f7cf6;
}
.body-cell.tone-paste-error {
  background: #fff3cd !important;
  box-shadow: inset 3px 0 0 #e6a23c;
}
.body-cell.tone-server-error,
.body-cell.tone-sent-rejected {
  background: #fde2e2 !important;
  box-shadow: inset 3px 0 0 #f56c6c;
}
.body-cell.tone-sent-pending {
  background: #fdf6ec !important;
  box-shadow: inset 3px 0 0 #e6a23c;
}
.mark-icon {
  position: absolute;
  top: 3px;
  right: 3px;
  font-size: 13px;
}
.mark-yellow { color: #d48806; }
.mark-red { color: #e5484d; }
.mark-amber { color: #d48806; }

.body-cell.cell-editing {
  background: #fff !important;
  overflow: visible;
}

/* 框选批量浮条 */
.vg-batch-bar {
  position: fixed;
  z-index: 900;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: #ffffff;
  border: 1px solid #c6d4f5;
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(31, 68, 145, 0.22);
  font-size: 12.5px;
  max-width: calc(100vw - 24px);
  flex-wrap: nowrap;
  white-space: nowrap;
}
.bar-count {
  font-weight: 600;
  color: #1d4ed8;
  background: #eaf1ff;
  padding: 3px 9px;
  border-radius: 999px;
}
.bar-hint {
  color: #b45309;
  font-size: 12px;
}
.opt-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 8px;
  background: #909399;
}
.opt-dot[data-status='未开工'] { background: #94a3b8; }
.opt-dot[data-status='进行中'] { background: #409eff; }
.opt-dot[data-status='已完工'] { background: #67c23a; }
.opt-dot[data-status='待验收'] { background: #e6a23c; }
</style>
