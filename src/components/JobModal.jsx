import { useMemo, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'
import { wallToUtc, zonedParts, fmtTime, TZ_LABELS } from '../lib/datetime.js'
import { describeRecurrence } from '../lib/recurrence.js'

const TASK_TYPES = ['打药', '施肥', '采果', '除草']
const UNITS = ['L', 'kg', '次']

// 把 UTC 毫秒转成 datetime-local 需要的“墙钟”字符串
function toLocalInput(ms, tz) {
  const p = zonedParts(ms, tz)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
}

function emptyForm(tz, preset, anchorDayMs) {
  const base = anchorDayMs || Date.now()
  const p = zonedParts(base, tz)
  const startMs = wallToUtc(p.year, p.month, p.day, 8, 0, tz)
  return {
    mode: 'create',
    resourceId: preset?.resourceId || '',
    plotNo: preset?.plotNo || '',
    taskType: preset?.taskType || '打药',
    operator: preset?.operator || '',
    productName: preset?.productName || '',
    dose: preset?.dose ?? '',
    doseUnit: preset?.doseUnit || 'L',
    note: preset?.note || '',
    startInput: toLocalInput(startMs, tz),
    durationMin: preset?.durationMin || 120,
    recurEnabled: false,
    recurFreq: 'weekly',
    recurInterval: 1,
    recurUntil: '',
    poolTaskId: preset?.poolTaskId || '',
    occurrence: preset?.occurrence || null
  }
}

export default function JobModal() {
  const editingJob = useCalendarStore((s) => s.editingJob)
  const closeEditor = useCalendarStore((s) => s.closeEditor)
  const resources = useCalendarStore((s) => s.resources)
  const settings = useCalendarStore((s) => s.settings)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const upsertJobFromForm = useCalendarStore((s) => s.upsertJobFromForm)
  const deleteOccurrence = useCalendarStore((s) => s.deleteOccurrence)
  const effectiveJobs = useCalendarStore((s) => s.effectiveJobs)

  const tz = settingsDraft?.orchardTimeZone || settings.orchardTimeZone
  const [scope, setScope] = useState('once')
  const [errors, setErrors] = useState({})

  const initial = useMemo(() => {
    if (!editingJob) return null
    if (editingJob.mode === 'create') {
      return emptyForm(tz, editingJob.job, editingJob.job?.anchorDayMs)
    }
    // edit
    const occ = editingJob.occurrence
    const f = emptyForm(tz, null)
    f.mode = 'edit'
    f.occurrence = occ
    f.resourceId = occ.resourceId
    f.plotNo = occ.plotNo
    f.taskType = occ.taskType
    f.operator = occ.operator
    f.productName = occ.productName
    f.dose = occ.dose
    f.doseUnit = occ.doseUnit
    f.note = occ.note
    f.startInput = toLocalInput(occ.startMs, tz)
    f.durationMin = Math.round((occ.endMs - occ.startMs) / 60000)
    f.recurEnabled = Boolean(occ.recurrence)
    f.recurFreq = occ.recurrence?.freq || 'weekly'
    f.recurInterval = occ.recurrence?.interval || 1
    f.recurUntil = occ.recurrence?.untilUtc
      ? toLocalInput(Date.parse(occ.recurrence.untilUtc), tz).slice(0, 10)
      : ''
    return f
  }, [editingJob, tz])

  const [form, setForm] = useState(initial)
  if (!editingJob || !form) return null

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const schedulable = resources.filter((r) => r.type === 'sprayer' || r.type === 'team')
  const isRecurringEdit = form.mode === 'edit' && Boolean(form.occurrence?.isRecurring)

  function parseTimes() {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(form.startInput)
    if (!m) return { err: '开始时间格式不正确' }
    const [, y, mo, d, h, mi] = m.map(Number)
    const startMs = wallToUtc(y, mo, d, h, mi, tz)
    const dur = Number(form.durationMin)
    if (!Number.isFinite(dur) || dur <= 0) return { err: '时长必须为正分钟数' }
    return { startMs, endMs: startMs + dur * 60000 }
  }

  function buildRecurrence() {
    if (!form.recurEnabled) return null
    const interval = Math.max(1, Number(form.recurInterval) || 1)
    let untilUtc = null
    if (form.recurUntil) {
      const [y, mo, d] = form.recurUntil.split('-').map(Number)
      untilUtc = new Date(wallToUtc(y, mo, d, 23, 59, tz)).toISOString()
    }
    return { freq: form.recurFreq, interval, untilUtc }
  }

  function validate(t) {
    const e = {}
    if (!form.resourceId) e.resourceId = '请选择打药机或采果队'
    if (!String(form.plotNo).trim()) e.plotNo = '请填写地块编号'
    if (!form.operator.trim()) e.operator = '请填写机手/负责人'
    if (!form.productName.trim()) e.productName = '请填写药剂或肥料名称'
    if (!(Number(form.dose) > 0)) e.dose = '用量需为正数'
    if (t.err) e.startInput = t.err
    if (form.recurEnabled && form.recurUntil && form.recurUntil < form.startInput.slice(0, 10)) {
      e.recurUntil = '重复截止日期不能早于开始日期'
    }
    return e
  }

  function submit() {
    const t = parseTimes()
    const e = validate(t)
    setErrors(e)
    if (Object.keys(e).length) return
    const recurrence = buildRecurrence()
    upsertJobFromForm(
      {
        mode: form.mode,
        occurrence: form.occurrence,
        poolTaskId: form.poolTaskId,
        resourceId: form.resourceId,
        plotNo: String(form.plotNo).trim(),
        taskType: form.taskType,
        operator: form.operator.trim(),
        productName: form.productName.trim(),
        dose: Number(form.dose),
        doseUnit: form.doseUnit,
        note: form.note.trim(),
        startMs: t.startMs,
        endMs: t.endMs,
        recurrence
      },
      isRecurringEdit ? scope : 'once'
    )
  }

  function doDelete() {
    if (!window.confirm(scope === 'series' ? '确定删除整串重复作业吗？' : '确定删除这一次作业吗？')) return
    deleteOccurrence(form.occurrence, isRecurringEdit ? scope : 'once')
    closeEditor()
  }

  const previewTimes = parseTimes()
  const parentJob = form.occurrence ? effectiveJobs().find((j) => j.id === form.occurrence.parentId) : null

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && closeEditor()}>
      <div className="modal">
        <div className="modal-head">
          <h3>{form.mode === 'create' ? '🆕 新排作业' : '✏️ 编辑作业'} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--gray-500)' }}>（{tz} {TZ_LABELS[tz] || ''}）</span></h3>
          <button className="btn ghost sm" onClick={closeEditor}>✕ 关闭</button>
        </div>

        <div className="modal-body">
          {isRecurringEdit && (
            <div className="scope-box">
              <b>这是重复作业（{describeRecurrence(form.occurrence.recurrence, tz)}）</b>
              <div className="scope-opts">
                <label>
                  <input type="radio" name="scope" checked={scope === 'once'} onChange={() => setScope('once')} />
                  只改这一次（{fmtTime(form.occurrence.startMs, tz)} 起，其他日期不动）
                </label>
                <label>
                  <input type="radio" name="scope" checked={scope === 'series'} onChange={() => setScope('series')} />
                  改整串（{parentJob ? describeRecurrence(parentJob.recurrence, tz) : '全部重复'}）
                </label>
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="form-field">
              <label>资源（打药机/采果队）<span className="req">*</span></label>
              <select value={form.resourceId} onChange={(e) => set('resourceId', e.target.value)}>
                <option value="">请选择…</option>
                <optgroup label="打药机">
                  {schedulable.filter((r) => r.type === 'sprayer').map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </optgroup>
                <optgroup label="采果队">
                  {schedulable.filter((r) => r.type === 'team').map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </optgroup>
              </select>
              {errors.resourceId && <span className="err">{errors.resourceId}</span>}
            </div>

            <div className="form-field">
              <label>地块编号<span className="req">*</span></label>
              <input list="plot-options" value={form.plotNo} onChange={(e) => set('plotNo', e.target.value)} placeholder="如 A1" />
              <datalist id="plot-options">
                {resources.filter((r) => r.type === 'plot').map((r) => (
                  <option key={r.id} value={r.name.split(' ')[0]}>{r.name}</option>
                ))}
              </datalist>
              {errors.plotNo && <span className="err">{errors.plotNo}</span>}
            </div>

            <div className="form-field">
              <label>作业类型<span className="req">*</span></label>
              <select value={form.taskType} onChange={(e) => set('taskType', e.target.value)}>
                {TASK_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>机手/负责人<span className="req">*</span></label>
              <input value={form.operator} onChange={(e) => set('operator', e.target.value)} placeholder="如 王建国" />
              {errors.operator && <span className="err">{errors.operator}</span>}
            </div>

            <div className="form-field">
              <label>药剂/肥料名<span className="req">*</span></label>
              <input value={form.productName} onChange={(e) => set('productName', e.target.value)} placeholder="如 阿维菌素 1.8% 乳油" />
              {errors.productName && <span className="err">{errors.productName}</span>}
            </div>

            <div className="form-field">
              <label>用量<span className="req">*</span></label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="number" min="0" step="0.1" style={{ flex: 1 }} value={form.dose} onChange={(e) => set('dose', e.target.value)} />
                <select value={form.doseUnit} onChange={(e) => set('doseUnit', e.target.value)} style={{ width: 78 }}>
                  {UNITS.map((u) => <option key={u}>{u}</option>)}
                </select>
              </div>
              {errors.dose && <span className="err">{errors.dose}</span>}
            </div>

            <div className="form-field">
              <label>开始时间（{tz} 墙钟）<span className="req">*</span></label>
              <input type="datetime-local" value={form.startInput} onChange={(e) => set('startInput', e.target.value)} />
              {errors.startInput && <span className="err">{errors.startInput}</span>}
            </div>

            <div className="form-field">
              <label>时长（分钟）<span className="req">*</span></label>
              <input type="number" min="15" step="15" value={form.durationMin} onChange={(e) => set('durationMin', e.target.value)} />
            </div>

            <div className="form-field full">
              <label>重复规则（按周 / 按几日重复）</label>
              <div className="recur-box">
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.recurEnabled} onChange={(e) => set('recurEnabled', e.target.checked)} />
                  启用重复
                </label>
                <label>
                  每
                  <input
                    type="number" min="1" max="12" style={{ width: 64, margin: '0 6px' }}
                    value={form.recurInterval}
                    disabled={!form.recurEnabled}
                    onChange={(e) => set('recurInterval', e.target.value)}
                  />
                </label>
                <select value={form.recurFreq} disabled={!form.recurEnabled} onChange={(e) => set('recurFreq', e.target.value)}>
                  <option value="days">天重复（每 N 天）</option>
                  <option value="weekly">周重复（每 N 周）</option>
                </select>
                <label>
                  截止日期
                  <input
                    type="date"
                    style={{ marginLeft: 6 }}
                    value={form.recurUntil}
                    disabled={!form.recurEnabled}
                    onChange={(e) => set('recurUntil', e.target.value)}
                  />
                </label>
                {form.recurEnabled && (
                  <span className="pill ok">
                    {describeRecurrence(buildRecurrence(), tz)}
                  </span>
                )}
              </div>
              {errors.recurUntil && <span className="err">{errors.recurUntil}</span>}
            </div>

            <div className="form-field full">
              <label>备注</label>
              <textarea rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="临时加单、天气要求等" />
            </div>
          </div>

          {!previewTimes.err && (
            <p style={{ marginTop: 12, fontSize: 12.5, color: 'var(--gray-500)' }}>
              预览（{tz}）：{fmtTime(previewTimes.startMs, tz)} – {fmtTime(previewTimes.endMs, tz)}
              <span style={{ marginLeft: 10 }}>
                UTC：{new Date(previewTimes.startMs).toISOString().slice(11, 16)} – {new Date(previewTimes.endMs).toISOString().slice(11, 16)}
              </span>
            </p>
          )}
        </div>

        <div className="modal-foot">
          <div>
            {form.mode === 'edit' && (
              <button className="btn danger sm" onClick={doDelete}>
                {scope === 'series' && isRecurringEdit ? '删除整串' : '删除这一次'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn" onClick={closeEditor}>取消</button>
            <button className="btn primary" onClick={submit}>
              {form.mode === 'create' ? '加入排期（保存到本地）' : isRecurringEdit ? (scope === 'series' ? '保存整串改动' : '仅保存这一次') : '保存改动'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
