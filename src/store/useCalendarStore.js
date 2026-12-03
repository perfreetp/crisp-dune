import { create } from 'zustand'
import { api, nextRequestSeq, ApiError } from '../api/client.js'
import { expandOccurrences } from '../lib/recurrence.js'
import { detectConflicts } from '../lib/conflicts.js'
import { startOfWeekUtc, weekDays, dayKey, isTomorrowLocal, DAY_MS } from '../lib/datetime.js'

const LS_KEY = 'orchard-calendar-drafts-v1'

// 本地草稿：接口失败/未保存时，所有改动先落 localStorage，保证刷新不丢
function loadDrafts() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return { jobDrafts: [], poolRemoves: [], settingsDraft: null }
    const parsed = JSON.parse(raw)
    return {
      jobDrafts: Array.isArray(parsed.jobDrafts) ? parsed.jobDrafts : [],
      poolRemoves: Array.isArray(parsed.poolRemoves) ? parsed.poolRemoves : [],
      settingsDraft: parsed.settingsDraft || null
    }
  } catch {
    return { jobDrafts: [], poolRemoves: [], settingsDraft: null }
  }
}

function saveDrafts(state) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      jobDrafts: state.jobDrafts,
      poolRemoves: state.poolRemoves,
      settingsDraft: state.settingsDraft
    }))
  } catch { /* 隐私模式等场景忽略 */ }
}

let localIdSeq = 0
function newLocalId() {
  localIdSeq += 1
  return `local-${Date.now()}-${localIdSeq}`
}

function applyDrafts(jobs, drafts) {
  // 草稿按时间顺序回放：upsert / delete
  const map = new Map(jobs.map((j) => [j.id, j]))
  for (const d of drafts) {
    if (d.op === 'delete') map.delete(d.id)
    else map.set(d.job.id, d.job)
  }
  return [...map.values()]
}

function describeOp(op, tz) {
  const j = op.job
  if (op.op === 'delete') return `删除作业 ${op.id}`
  const dk = j?.startUtc ? dayKey(Date.parse(j.startUtc), tz) : '?'
  return `${op.op === 'insert' ? '新增' : '修改'} ${dk} 地块${j.plotNo}「${j.taskType}」`
}

export const useCalendarStore = create((set, get) => ({
  // —— 服务端数据 ——
  resources: [],
  poolTasks: [],
  settings: { orchardTimeZone: 'Asia/Shanghai', workdayStart: 6, workdayEnd: 20 },
  jobs: [], // 已加载周的作业定义合集（带 weekKey 去重）
  loadedWeekKeys: [],

  // —— 本地草稿（未保存改动）——
  jobDrafts: loadDrafts().jobDrafts,
  poolRemoves: loadDrafts().poolRemoves,
  settingsDraft: loadDrafts().settingsDraft,

  // —— UI / 加载状态 ——
  weekAnchorMs: Date.now(),
  weekLoading: false,
  weekError: null,
  skeletonWeekKey: null,
  expandedSeries: {}, // seriesId -> bool，重复作业展开/折叠
  editingJob: null,   // 弹窗上下文 { mode:'create'|'edit', job, occurrence }
  liveDrag: null,     // 拖动中的预览 occurrence
  saving: false,
  saveResult: null,   // 上次批量保存结果
  saveError: null,
  lastRequestSeq: null,
  initLoaded: false,

  // —————————————— 初始化 ——————————————
  init: async () => {
    if (get().initLoaded) return
    const [resRes, poolRes, setRes] = await Promise.all([
      api.getResources(),
      api.getPoolTasks(),
      api.getSettings()
    ])
    set({
      resources: resRes.data,
      poolTasks: poolRes.data,
      settings: setRes.data,
      initLoaded: true
    })
    const tz = get().settingsDraft?.orchardTimeZone || setRes.data.orchardTimeZone
    await get().loadWeek(startOfWeekUtc(Date.now(), tz))
  },

  // —————————————— 按周增量拉取 ——————————————
  loadWeek: async (weekStartUtcMs, { force = false } = {}) => {
    const tz = get().settingsDraft?.orchardTimeZone || get().settings.orchardTimeZone
    const days = weekDays(weekStartUtcMs, tz)
    const weekKey = dayKey(days[0], tz)
    if (!force && get().loadedWeekKeys.includes(weekKey) && !get().weekError) {
      set({ weekAnchorMs: weekStartUtcMs })
      return
    }
    set({ weekLoading: true, weekError: null, skeletonWeekKey: weekKey, weekAnchorMs: weekStartUtcMs })
    try {
      const fromUtc = new Date(days[0]).toISOString()
      const toUtc = new Date(days[6] + DAY_MS - 1).toISOString()
      const res = await api.getWeekJobs(fromUtc, toUtc, weekKey)
      set((s) => {
        // 合并去重：同 id 以新数据替换
        const incoming = new Map(res.data.map((j) => [j.id, j]))
        const merged = [...s.jobs.filter((j) => !incoming.has(j.id)), ...incoming.values()]
        return {
          jobs: merged,
          loadedWeekKeys: s.loadedWeekKeys.includes(weekKey) ? s.loadedWeekKeys : [...s.loadedWeekKeys, weekKey],
          weekLoading: false,
          skeletonWeekKey: null
        }
      })
    } catch (err) {
      set({
        weekLoading: false,
        skeletonWeekKey: null,
        weekError: err instanceof ApiError ? err : new ApiError(String(err))
      })
    }
  },

  retryLoadWeek: () => get().loadWeek(get().weekAnchorMs),
  goPrevWeek: () => {
    get().loadWeek(get().weekAnchorMs - 7 * DAY_MS)
  },
  goNextWeek: () => get().loadWeek(get().weekAnchorMs + 7 * DAY_MS),
  goThisWeek: () => {
    const tz = get().settingsDraft?.orchardTimeZone || get().settings.orchardTimeZone
    return get().loadWeek(startOfWeekUtc(Date.now(), tz))
  },

  toggleSeries: (seriesId) => set((s) => ({
    expandedSeries: { ...s.expandedSeries, [seriesId]: !s.expandedSeries[seriesId] }
  })),

  // —————————————— 时区切换 ——————————————
  // 存草稿：UTC 数据不动，仅渲染层换时区。
  // 周锚点必须按新时区重算：旧锚点是“原时区周一 00:00 的 UTC 时刻”，
  // 在偏移更大的时区里可能落在周日，直接复用会导致整周错位、作业渲染为空。
  setTimezone: (tz) => {
    const oldTz = get().settingsDraft?.orchardTimeZone || get().settings.orchardTimeZone
    set((s) => ({ settingsDraft: { ...(s.settingsDraft || s.settings), orchardTimeZone: tz } }))
    saveDrafts(get())
    // 取当前视图中部（第 4 天）作为稳定锚点，再在新时区里找它所属周的周一
    const oldDays = weekDays(get().weekAnchorMs, oldTz)
    const middle = oldDays[3] + 12 * 3600000
    const newWeekStart = startOfWeekUtc(middle, tz)
    // 清空周缓存以便按新时区划片重新拉取（作业定义本身不变）
    set({ loadedWeekKeys: [] })
    void get().loadWeek(newWeekStart, { force: true })
  },

  // —————————————— 弹窗 ——————————————
  openCreate: (preset) => set({ editingJob: { mode: 'create', job: preset || null, occurrence: null } }),
  openEdit: (occurrence) => set({ editingJob: { mode: 'edit', job: null, occurrence } }),
  closeEditor: () => set({ editingJob: null }),

  setLiveDrag: (occurrenceOrNull) => set({ liveDrag: occurrenceOrNull }),

  // —————————————— 草稿写入 ——————————————
  pushDraft: (op) => {
    set((s) => ({ jobDrafts: [...s.jobDrafts, { ...op, at: Date.now() }] }))
    saveDrafts(get())
  },

  // 拖拽 occurrence：scope='once' 只改这一次（exception），scope='series' 改整串
  moveOccurrence: (occurrence, nextStartMs, scope) => {
    const duration = occurrence.endMs - occurrence.startMs
    const nextStartUtc = new Date(nextStartMs).toISOString()
    const nextEndUtc = new Date(nextStartMs + duration).toISOString()

    if (scope === 'once' && occurrence.isRecurring) {
      // 找到父作业
      const parent = get().effectiveJobs().find((j) => j.id === occurrence.parentId)
      const exception = {
        id: newLocalId(),
        resourceId: occurrence.resourceId,
        plotNo: occurrence.plotNo,
        taskType: occurrence.taskType,
        operator: occurrence.operator,
        productName: occurrence.productName,
        dose: occurrence.dose,
        doseUnit: occurrence.doseUnit,
        note: occurrence.note,
        startUtc: nextStartUtc,
        endUtc: nextEndUtc,
        seriesId: occurrence.seriesId,
        recurrence: null,
        exceptionOf: occurrence.parentId,
        exceptionOfStartUtc: occurrence.originalStartUtc,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      get().pushDraft({ op: 'insert', job: exception })
      return
    }

    if (scope === 'series' && occurrence.isRecurring) {
      const parent = get().effectiveJobs().find((j) => j.id === occurrence.parentId)
      if (!parent) return
      // 整串平移：以“这一次在系列中的原始起点”为基准计算位移
      const originMs = Date.parse(occurrence.originalStartUtc)
      const delta = nextStartMs - originMs
      const updated = {
        ...parent,
        startUtc: new Date(Date.parse(parent.startUtc) + delta).toISOString(),
        endUtc: new Date(Date.parse(parent.endUtc) + delta).toISOString(),
        updatedAt: new Date().toISOString()
      }
      // 整串平移后，旧 exception 作废：用删除草稿清掉它们
      const staleExceptions = get().effectiveJobs().filter(
        (j) => j.exceptionOf === parent.id
      )
      set((s) => {
        const extra = staleExceptions.map((j) => ({ op: 'delete', id: j.id, at: Date.now() }))
        return { jobDrafts: [...s.jobDrafts, ...extra, { op: 'update', job: updated, at: Date.now() }] }
      })
      saveDrafts(get())
      return
    }

    // 单次作业（或非重复 occurrence）：直接 update
    const job = get().effectiveJobs().find((j) => j.id === occurrence.jobId)
    if (!job) return
    const updated = {
      ...job,
      resourceId: occurrence.resourceId, // 拖到别的资源行时由调用方先改 occurrence
      startUtc: nextStartUtc,
      endUtc: nextEndUtc,
      updatedAt: new Date().toISOString()
    }
    get().pushDraft({ op: job.id.startsWith('local-') ? 'insert' : 'update', job: updated })
  },

  // 拖拽到不同资源行
  reassignOccurrence: (occurrence, resourceId, scope) => {
    if (scope === 'once' && occurrence.isRecurring) {
      const exception = {
        id: newLocalId(),
        resourceId,
        plotNo: occurrence.plotNo,
        taskType: occurrence.taskType,
        operator: occurrence.operator,
        productName: occurrence.productName,
        dose: occurrence.dose,
        doseUnit: occurrence.doseUnit,
        note: occurrence.note,
        startUtc: occurrence.startUtc,
        endUtc: occurrence.endUtc,
        seriesId: occurrence.seriesId,
        recurrence: null,
        exceptionOf: occurrence.parentId,
        exceptionOfStartUtc: occurrence.originalStartUtc,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      get().pushDraft({ op: 'insert', job: exception })
      return
    }
    const targetId = occurrence.isRecurring ? occurrence.parentId : occurrence.jobId
    const job = get().effectiveJobs().find((j) => j.id === targetId)
    if (!job) return
    get().pushDraft({
      op: job.id.startsWith('local-') ? 'insert' : 'update',
      job: { ...job, resourceId, updatedAt: new Date().toISOString() }
    })
  },

  // 弹窗保存（新建/编辑，含整串编辑）
  upsertJobFromForm: (form, scope) => {
    const state = get()
    const tz = state.settingsDraft?.orchardTimeZone || state.settings.orchardTimeZone
    const startUtc = new Date(form.startMs).toISOString()
    const endUtc = new Date(form.endMs).toISOString()

    if (form.mode === 'create') {
      const job = {
        id: newLocalId(),
        resourceId: form.resourceId,
        plotNo: form.plotNo,
        taskType: form.taskType,
        operator: form.operator,
        productName: form.productName,
        dose: Number(form.dose),
        doseUnit: form.doseUnit,
        note: form.note || '',
        startUtc,
        endUtc,
        seriesId: form.recurrence ? `ser-${newLocalId()}` : null,
        recurrence: form.recurrence,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      get().pushDraft({ op: 'insert', job })
      // 来自待排池的任务排期后移除
      if (form.poolTaskId) get().removePoolTaskLocally(form.poolTaskId)
      set({ editingJob: null })
      return
    }

    // 编辑已有 occurrence
    const occ = form.occurrence
    if (scope === 'once' && occ.isRecurring) {
      const exception = {
        id: newLocalId(),
        resourceId: form.resourceId,
        plotNo: form.plotNo,
        taskType: form.taskType,
        operator: form.operator,
        productName: form.productName,
        dose: Number(form.dose),
        doseUnit: form.doseUnit,
        note: form.note || '',
        startUtc,
        endUtc,
        seriesId: occ.seriesId,
        recurrence: null,
        exceptionOf: occ.parentId,
        exceptionOfStartUtc: occ.originalStartUtc,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      get().pushDraft({ op: 'insert', job: exception })
      set({ editingJob: null })
      return
    }

    const targetId = occ.isRecurring ? occ.parentId : occ.jobId
    const job = state.effectiveJobs().find((j) => j.id === targetId)
    if (!job) return
    const updated = {
      ...job,
      resourceId: form.resourceId,
      plotNo: form.plotNo,
      taskType: form.taskType,
      operator: form.operator,
      productName: form.productName,
      dose: Number(form.dose),
      doseUnit: form.doseUnit,
      note: form.note || '',
      startUtc,
      endUtc,
      recurrence: form.recurrence ?? job.recurrence,
      updatedAt: new Date().toISOString()
    }
    get().pushDraft({ op: job.id.startsWith('local-') ? 'insert' : 'update', job: updated })
    set({ editingJob: null })
    void tz
  },

  deleteOccurrence: (occurrence, scope) => {
    const state = get()
    if (scope === 'once' && occurrence.isRecurring) {
      const exception = {
        id: newLocalId(),
        ...Object.fromEntries(Object.entries(occurrence).filter(([k]) =>
          ['resourceId', 'plotNo', 'taskType', 'operator', 'productName', 'dose', 'doseUnit', 'note'].includes(k))),
        startUtc: occurrence.startUtc,
        endUtc: occurrence.endUtc,
        seriesId: occurrence.seriesId,
        recurrence: null,
        status: 'cancelled',
        exceptionOf: occurrence.parentId,
        exceptionOfStartUtc: occurrence.originalStartUtc,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      get().pushDraft({ op: 'insert', job: exception })
      return
    }
    const targetId = occurrence.isRecurring ? occurrence.parentId : occurrence.jobId
    const job = state.effectiveJobs().find((j) => j.id === targetId)
    if (!job) return
    if (job.id.startsWith('local-')) {
      // 本地尚未保存的作业：直接从草稿里撤掉
      set((s) => ({ jobDrafts: s.jobDrafts.filter((d) => d.job?.id !== job.id) }))
      saveDrafts(get())
    } else {
      get().pushDraft({ op: 'delete', id: job.id })
    }
  },

  // —————————————— 待排作业池 ——————————————
  removePoolTaskLocally: (id) => {
    set((s) => ({
      poolTasks: s.poolTasks.filter((t) => t.id !== id),
      poolRemoves: s.poolRemoves.includes(id) ? s.poolRemoves : [...s.poolRemoves, id]
    }))
    saveDrafts(get())
  },

  createPoolTask: async (form) => {
    const res = await api.createPoolTask(form)
    set((s) => ({ poolTasks: [...s.poolTasks, res.data] }))
    return res.data
  },

  // —————————————— 派生数据 ——————————————
  effectiveJobs: () => applyDrafts(get().jobs, get().jobDrafts),

  effectivePoolTasks: () => get().poolTasks.filter((t) => !get().poolRemoves.includes(t.id)),

  selectWeekView: () => {
    const state = get()
    const tz = state.settingsDraft?.orchardTimeZone || state.settings.orchardTimeZone
    const days = weekDays(state.weekAnchorMs, tz)
    const fromMs = days[0]
    const toMs = days[6] + DAY_MS
    const jobs = applyDrafts(state.jobs, state.jobDrafts)
    let occurrences = expandOccurrences(jobs, fromMs, toMs, tz)
    const resMap = new Map(state.resources.map((r) => [r.id, r]))
    occurrences = occurrences.map((o) => {
      const r = resMap.get(o.resourceId)
      return { ...o, resourceName: r?.name || o.resourceId, resourceType: r?.type || 'sprayer', resourceTypeName: r?.type === 'team' ? '采果队' : r?.type === 'sprayer' ? '打药机' : '资源' }
    })
    // 拖动预览：用 liveDrag 临时替换同 occurrenceId 的项
    if (state.liveDrag) {
      const ld = state.liveDrag
      const r = resMap.get(ld.resourceId)
      const decorated = { ...ld, resourceName: r?.name || ld.resourceId, resourceType: r?.type || 'sprayer', resourceTypeName: r?.type === 'team' ? '采果队' : '打药机' }
      occurrences = occurrences.filter((o) => o.occurrenceId !== ld.occurrenceId)
      occurrences.push(decorated)
    }
    const { conflictIds, groups } = detectConflicts(occurrences)
    const nowMs = Date.now()
    occurrences = occurrences.map((o) => ({
      ...o,
      hasConflict: conflictIds.has(o.occurrenceId),
      isTomorrow: isTomorrowLocal(o.startMs, nowMs, tz)
    }))
    return { days, occurrences, conflictGroups: groups, tz, fromMs, toMs }
  },

  // —————————————— 批量保存 ——————————————
  pendingCount: () => get().jobDrafts.length + get().poolRemoves.length + (get().settingsDraft ? 1 : 0),

  pendingDescriptions: () => {
    const tz = get().settingsDraft?.orchardTimeZone || get().settings.orchardTimeZone
    const items = get().jobDrafts.map((d) => describeOp(d, tz))
    get().poolRemoves.forEach((id) => items.push(`待排池移除 ${id}`))
    if (get().settingsDraft) items.push(`时区切换为 ${get().settingsDraft.orchardTimeZone}`)
    return items
  },

  saveAll: async () => {
    const state = get()
    if (state.saving) return
    const requestSeq = nextRequestSeq()
    const ops = state.jobDrafts.map((d) => {
      if (d.op === 'delete') return { op: 'delete', id: d.id }
      return { op: d.op, job: d.job }
    })
    set({ saving: true, saveError: null, lastRequestSeq: requestSeq })
    try {
      // 池任务删除与设置保存并行（各自独立接口）
      const poolDeletes = state.poolRemoves.map((id) => api.deletePoolTask(id).catch((e) => ({ __err: e, id })))
      const settingsPut = state.settingsDraft
        ? api.updateSettings(state.settingsDraft).catch((e) => ({ __err: e }))
        : Promise.resolve(null)

      const [batchRes, poolResults, settingsResult] = await Promise.all([
        ops.length ? api.batchSave(ops, requestSeq) : Promise.resolve({ data: { results: [], failures: [], allSuccess: true } }),
        Promise.all(poolDeletes),
        settingsPut
      ])

      const poolFailures = poolResults.filter((r) => r && r.__err).map((r) => ({
        reason: 'POOL_DELETE',
        message: `待排任务 ${r.id} 移除失败：${r.__err.message}`,
        id: r.id
      }))
      const settingsFailure = settingsResult?.__err
        ? [{ reason: 'SETTINGS', message: `时区设置保存失败：${settingsResult.__err.message}` }]
        : []

      const failures = [...(batchRes.data.failures || []), ...poolFailures, ...settingsFailure]
      const allSuccess = failures.length === 0 && batchRes.data.allSuccess !== false

      if (allSuccess) {
        // 成功：把草稿合并进本地基线，清空草稿
        set((s) => ({
          jobs: applyDrafts(s.jobs, s.jobDrafts).map((j) => {
            const saved = batchRes.data.results.find((r) => r.id === j.id)
            return saved ? { ...j, id: saved.id } : j
          }),
          jobDrafts: [],
          poolRemoves: [],
          poolTasks: s.poolTasks.filter((t) => !s.poolRemoves.includes(t.id)),
          settingsDraft: null,
          settings: state.settingsDraft || s.settings,
          saving: false,
          saveResult: { ok: true, at: Date.now(), requestSeq, savedCount: batchRes.data.results.length },
          saveError: null
        }))
        saveDrafts(get())
      } else {
        // 部分失败：成功的条目从草稿移除，失败条目保留（含哪天哪条）
        const okIds = new Set(batchRes.data.results?.map((r) => r.id) || [])
        const failedPoolIds = new Set(poolFailures.map((f) => f.id))
        set((s) => ({
          jobDrafts: s.jobDrafts.filter((d) => !okIds.has(d.job?.id) && !okIds.has(d.id)),
          poolRemoves: s.poolRemoves.filter((id) => failedPoolIds.has(id)),
          poolTasks: s.poolTasks.filter((t) => !s.poolRemoves.includes(t.id) || failedPoolIds.has(t.id)),
          settingsDraft: settingsFailure.length ? s.settingsDraft : null,
          settings: settingsFailure.length ? s.settings : (s.settingsDraft || s.settings),
          saving: false,
          saveResult: { ok: false, at: Date.now(), requestSeq, failures },
          saveError: null
        }))
        saveDrafts(get())
      }
      return { allSuccess, failures }
    } catch (err) {
      // 整体失败（如模拟 500）：本地草稿原样保留，可重试；同一 requestSeq 重试也安全（服务端幂等）
      set({
        saving: false,
        saveError: err instanceof ApiError ? err : new ApiError(String(err)),
        saveResult: null
      })
      return { allSuccess: false, fatal: true, error: err }
    }
  },

  retrySave: () => get().saveAll(),

  discardDrafts: () => {
    set({ jobDrafts: [], poolRemoves: [], settingsDraft: null, saveResult: null, saveError: null })
    saveDrafts(get())
  },

  // 调试：故障注入 / 重置
  setFailMode: async (mode, target) => {
    await api.setFailMode(mode, target)
  },
  resetAll: async () => {
    await api.resetData()
    localStorage.removeItem(LS_KEY)
    set({
      jobs: [], loadedWeekKeys: [], jobDrafts: [], poolRemoves: [], settingsDraft: null,
      saveResult: null, saveError: null, expandedSeries: {}
    })
    await get().init()
  }
}))
