import { defineStore } from 'pinia'

/**
 * 清单核对暂存区（全部改动先存本地）
 *
 * 单元格维度的覆盖优先级：
 *   staging[key]            本地待提交改动（蓝标；若带 serverError 则红标）
 *   pasteErrors[key]        粘贴格式不合格（黄标 + 原因）
 *   sent[key]               已统一提交、进入复核流程的覆盖值（琥珀=待复核 / 红=复核退回）
 *   服务端行原始值
 *
 * key = `${itemId}__${field}`，同一格多次编辑只保留一条待提交改动。
 * 暂存内容持久化到 localStorage，刷新不丢失。
 */

const PERSIST_KEY = 'crp-check-staging-v1'

function loadPersisted() {
  try {
    const raw = localStorage.getItem(PERSIST_KEY)
    if (raw) {
      const data = JSON.parse(raw)
      return {
        staging: data.staging || {},
        pasteErrors: data.pasteErrors || {},
        sent: data.sent || {},
      }
    }
  } catch {
    /* ignore */
  }
  return { staging: {}, pasteErrors: {}, sent: {} }
}

function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export const useCheckStore = defineStore('check', {
  state: () => {
    const persisted = loadPersisted()
    return {
      staging: persisted.staging,
      pasteErrors: persisted.pasteErrors,
      sent: persisted.sent,
      lastSubmitAt: null,
    }
  },
  getters: {
    stagingList(state) {
      return Object.values(state.staging).sort((a, b) => (a.at < b.at ? 1 : -1))
    },
    stagingCount(state) {
      return Object.keys(state.staging).length
    },
    pasteErrorList(state) {
      return Object.values(state.pasteErrors).sort((a, b) => (a.at < b.at ? 1 : -1))
    },
    pasteErrorCount(state) {
      return Object.keys(state.pasteErrors).length
    },
    serverErrorCount(state) {
      return Object.values(state.staging).filter((s) => s.serverError).length
    },
    sentList(state) {
      return Object.values(state.sent).sort((a, b) => (b.submittedAt < a.submittedAt ? -1 : 1))
    },
    /** 变更摘要：按字段统计条数 */
    fieldSummary(state) {
      const map = {}
      for (const s of Object.values(state.staging)) {
        map[s.field] = (map[s.field] || 0) + 1
      }
      return map
    },
    /** 按楼栋统计待提交条数 */
    buildingSummary(state) {
      const map = {}
      for (const s of Object.values(state.staging)) {
        map[s.building] = (map[s.building] || 0) + 1
      }
      return Object.entries(map)
        .map(([building, count]) => ({ building, count }))
        .sort((a, b) => a.building.localeCompare(b.building, 'zh-CN', { numeric: true }))
    },
    hasAnyDraft(state) {
      return Object.keys(state.staging).length > 0 || Object.keys(state.pasteErrors).length > 0
    },
  },
  actions: {
    persist() {
      try {
        localStorage.setItem(
          PERSIST_KEY,
          JSON.stringify({ staging: this.staging, pasteErrors: this.pasteErrors, sent: this.sent }),
        )
      } catch {
        /* 存储满或隐私模式时忽略 */
      }
    },
    keyOf(itemId, field) {
      return `${itemId}__${field}`
    },
    /** 网格读取单元格当前应显示的值 */
    displayValue(item, field) {
      const key = this.keyOf(item.id, field)
      const st = this.staging[key]
      if (st) return st.newValue
      const se = this.sent[key]
      if (se) return se.newValue
      return item[field]
    },
    /** 单元格标记状态：none | staged | server-error | paste-error | sent-pending | sent-rejected */
    cellMark(item, field) {
      const key = this.keyOf(item.id, field)
      const pe = this.pasteErrors[key]
      if (pe) return { tone: 'paste-error', reason: pe.reason, raw: pe.raw }
      const st = this.staging[key]
      if (st) {
        if (st.serverError) return { tone: 'server-error', reason: st.serverError.reason, at: st.serverError.at }
        return { tone: 'staged', source: st.source, at: st.at }
      }
      const se = this.sent[key]
      if (se) {
        if (se.reviewStatus === 'rejected') {
          return { tone: 'sent-rejected', reason: se.rejectReason || '复核退回', reviewedBy: se.reviewedBy, reviewedAt: se.reviewedAt }
        }
        return { tone: 'sent-pending', orderId: se.orderId, submittedAt: se.submittedAt }
      }
      return { tone: 'none' }
    },
    /**
     * 暂存一格改动。value 必须是已通过 validateCell 的规范化值。
     * 若改回原始值则撤销该格暂存。
     */
    stageCell(item, field, value, source = 'edit') {
      const key = this.keyOf(item.id, field)
      const existing = this.staging[key]
      const baseOld = existing ? existing.oldValue : item[field]
      if (String(value) === String(baseOld)) {
        delete this.staging[key]
      } else {
        this.staging[key] = {
          key,
          clientKey: key,
          itemId: item.id,
          building: item.building,
          unit: item.unit,
          field,
          oldValue: baseOld,
          newValue: value,
          source,
          at: new Date().toISOString(),
          serverError: null,
        }
      }
      // 该格此前的粘贴格式问题随有效写入清除
      delete this.pasteErrors[key]
      this.persist()
      return true
    },
    addPasteError({ item, field, raw, reason }) {
      const key = this.keyOf(item.id, field)
      this.pasteErrors[key] = {
        key,
        itemId: item.id,
        building: item.building,
        unit: item.unit,
        field,
        raw: String(raw ?? ''),
        reason,
        at: new Date().toISOString(),
      }
      this.persist()
    },
    removePasteError(key) {
      delete this.pasteErrors[key]
      this.persist()
    },
    discardStaging(key) {
      delete this.staging[key]
      this.persist()
    },
    clearStaging() {
      this.staging = {}
      this.pasteErrors = {}
      this.persist()
    },
    clearPasteErrors() {
      this.pasteErrors = {}
      this.persist()
    },
    /** 构造提交载荷 */
    buildSubmitChanges() {
      return this.stagingList.map((s) => ({
        clientKey: s.clientKey,
        itemId: s.itemId,
        field: s.field,
        newValue: s.newValue,
        source: s.source,
      }))
    },
    /**
     * 处理服务端逐条校验结果。
     * ok 的条目移出暂存、进入 sent（待复核覆盖）；失败条目留在暂存并红标。
     */
    applySubmitResult(result) {
      let accepted = 0
      let failed = 0
      const now = new Date().toISOString()
      for (const r of result.results || []) {
        const key = r.clientKey
        if (!key) continue
        const st = this.staging[key]
        if (r.ok) {
          delete this.staging[key]
          this.sent[key] = {
            key,
            itemId: r.itemId,
            building: st?.building || '',
            unit: st?.unit || '',
            field: r.field,
            oldValue: st?.oldValue ?? r.normalizedValue,
            newValue: r.normalizedValue,
            orderId: result.orderId,
            entryId: r.entryId,
            submittedAt: now,
            reviewStatus: 'pending',
            rejectReason: null,
            reviewedBy: null,
            reviewedAt: null,
          }
          accepted++
        } else {
          if (st) {
            st.serverError = { reason: r.reason, at: now }
            // 触发响应式
            this.staging[key] = { ...st }
          }
          failed++
        }
      }
      this.lastSubmitAt = now
      this.persist()
      return { accepted, failed, orderId: result.orderId }
    },
    /** 用服务端变更单列表对账 sent 覆盖层（复核结论回写） */
    reconcileOrders(orders) {
      const entryMap = new Map()
      for (const o of orders || []) {
        for (const e of o.entries || []) entryMap.set(e.id, { orderId: o.id, ...e })
      }
      let changed = false
      for (const key of Object.keys(this.sent)) {
        const se = this.sent[key]
        const e = se.entryId ? entryMap.get(se.entryId) : null
        if (!e) continue
        if (e.reviewStatus === 'confirmed') {
          // 服务端已回写清单行，本地覆盖可移除（页面重新拉取后显示新值）
          delete this.sent[key]
          changed = true
        } else if (e.reviewStatus === 'rejected') {
          if (se.reviewStatus !== 'rejected' || se.rejectReason !== e.rejectReason) {
            se.reviewStatus = 'rejected'
            se.rejectReason = e.rejectReason
            se.reviewedBy = e.reviewedBy
            se.reviewedAt = e.reviewedAt
            changed = true
          }
        } else {
          se.reviewStatus = 'pending'
        }
      }
      if (changed) this.persist()
    },
    /** 复核退回后，把该格退回暂存区供项目办修改重提 */
    reworkSent(key) {
      const se = this.sent[key]
      if (!se) return
      this.staging[key] = {
        key,
        clientKey: key,
        itemId: se.itemId,
        building: se.building || '',
        unit: se.unit || '',
        field: se.field,
        oldValue: se.oldValue ?? se.newValue,
        newValue: se.newValue,
        source: 'review-rework',
        at: new Date().toISOString(),
        serverError: {
          reason: `复核退回：${se.rejectReason || '请修改后重新提交'}（${se.reviewedBy || '复核员'} ${fmtTime(se.reviewedAt)}）`,
          at: se.reviewedAt || new Date().toISOString(),
        },
      }
      delete this.sent[key]
      this.persist()
    },
  },
})
