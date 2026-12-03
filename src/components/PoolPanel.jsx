import { useMemo, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'

export default function PoolPanel() {
  const poolTasks = useCalendarStore((s) => s.poolTasks)
  const poolRemoves = useCalendarStore((s) => s.poolRemoves)
  const openCreate = useCalendarStore((s) => s.openCreate)
  const createPoolTask = useCalendarStore((s) => s.createPoolTask)
  const visibleTasks = useMemo(
    () => poolTasks.filter((t) => !poolRemoves.includes(t.id)),
    [poolTasks, poolRemoves]
  )
  const [showForm, setShowForm] = useState(false)
  const [blank, setBlank] = useState({ plotNo: '', taskType: '打药', productName: '', dose: '', doseUnit: 'L', note: '', preferredResourceType: 'sprayer' })

  function onDragStart(e, task) {
    e.dataTransfer.setData('application/x-pool-task', JSON.stringify(task))
    e.dataTransfer.effectAllowed = 'copy'
    e.currentTarget.classList.add('dragging')
  }
  function onDragEnd(e) {
    e.currentTarget.classList.remove('dragging')
  }

  async function submitCreate() {
    if (!blank.plotNo.trim() || !blank.productName.trim() || !(Number(blank.dose) > 0)) {
      window.alert('地块编号、药剂/肥料名、正数用量为必填')
      return
    }
    await createPoolTask(blank)
    setBlank({ plotNo: '', taskType: '打药', productName: '', dose: '', doseUnit: 'L', note: '', preferredResourceType: 'sprayer' })
    setShowForm(false)
  }

  return (
    <section className="pool-panel card">
      <div style={{ padding: '14px 16px 0', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h3 className="section-title">
          🧺 待排作业池
          <span className="hint">把卡片拖到日历的「临时排期行」或任意资源行即可排期；共 {visibleTasks.length} 项</span>
        </h3>
        <span style={{ flex: 1 }} />
        <button className="btn sm" onClick={() => setShowForm((v) => !v)}>{showForm ? '收起' : '＋ 新建待排任务'}</button>
      </div>

      {showForm && (
        <div style={{ padding: '12px 16px 0' }} className="form-grid">
          <div className="form-field">
            <label>地块编号</label>
            <input value={blank.plotNo} onChange={(e) => setBlank({ ...blank, plotNo: e.target.value })} placeholder="如 B2" />
          </div>
          <div className="form-field">
            <label>作业类型</label>
            <select value={blank.taskType} onChange={(e) => setBlank({ ...blank, taskType: e.target.value })}>
              {['打药', '施肥', '采果', '除草'].map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label>药剂/肥料名</label>
            <input value={blank.productName} onChange={(e) => setBlank({ ...blank, productName: e.target.value })} />
          </div>
          <div className="form-field">
            <label>用量</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="number" style={{ flex: 1 }} value={blank.dose} onChange={(e) => setBlank({ ...blank, dose: e.target.value })} />
              <select style={{ width: 78 }} value={blank.doseUnit} onChange={(e) => setBlank({ ...blank, doseUnit: e.target.value })}>
                {['L', 'kg', '次'].map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div className="form-field full">
            <label>备注 / 偏好资源类型</label>
            <div style={{ display: 'flex', gap: 10 }}>
              <select style={{ width: 160 }} value={blank.preferredResourceType} onChange={(e) => setBlank({ ...blank, preferredResourceType: e.target.value })}>
                <option value="sprayer">偏好打药机</option>
                <option value="team">偏好采果队</option>
              </select>
              <input style={{ flex: 1 }} value={blank.note} onChange={(e) => setBlank({ ...blank, note: e.target.value })} placeholder="备注" />
              <button className="btn primary" onClick={submitCreate}>加入作业池</button>
            </div>
          </div>
        </div>
      )}

      {visibleTasks.length === 0 ? (
        <div className="state-box">
          <div className="big">🌿</div>
          待排作业池已清空，所有任务都已排入日历
        </div>
      ) : (
        <div className="pool-grid">
          {visibleTasks.map((task) => (
            <div
              key={task.id}
              className="pool-card"
              draggable
              onDragStart={(e) => onDragStart(e, task)}
              onDragEnd={onDragEnd}
              onDoubleClick={() => openCreate({
                plotNo: task.plotNo,
                taskType: task.taskType,
                productName: task.productName,
                dose: task.dose,
                doseUnit: task.doseUnit,
                note: task.note,
                poolTaskId: task.id,
                preferredResourceType: task.preferredResourceType
              })}
              title="拖拽到日历排期，或双击直接填表"
            >
              <div className="pc-head">
                <span className="pc-plot">地块 {task.plotNo}</span>
                <span className={`pill ${task.preferredResourceType === 'team' ? 'team' : 'sprayer'}`}>{task.taskType}</span>
              </div>
              <div className="pc-line">🧪 {task.productName}</div>
              <div className="pc-line">⚖️ 用量 {task.dose} {task.doseUnit}</div>
              {task.note && <div className="pc-note">📝 {task.note}</div>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
