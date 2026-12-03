import { useEffect, useState } from 'react'
import { useCalendarStore } from '../store/useCalendarStore.js'

export default function SaveBar() {
  const jobDrafts = useCalendarStore((s) => s.jobDrafts)
  const poolRemoves = useCalendarStore((s) => s.poolRemoves)
  const settingsDraft = useCalendarStore((s) => s.settingsDraft)
  const saving = useCalendarStore((s) => s.saving)
  const saveResult = useCalendarStore((s) => s.saveResult)
  const saveError = useCalendarStore((s) => s.saveError)
  const lastRequestSeq = useCalendarStore((s) => s.lastRequestSeq)
  const saveAll = useCalendarStore((s) => s.saveAll)
  const discardDrafts = useCalendarStore((s) => s.discardDrafts)
  const pendingDescriptions = useCalendarStore((s) => s.pendingDescriptions)

  const [showFailDetail, setShowFailDetail] = useState(false)
  const total = jobDrafts.length + poolRemoves.length + (settingsDraft ? 1 : 0)
  const visible = total > 0 || saving || saveError || (saveResult && !saveResult.ok)

  useEffect(() => {
    if (saveResult?.ok) setShowFailDetail(false)
  }, [saveResult])

  if (!visible) return null

  return (
    <div className="save-bar visible">
      <span className="sb-count">{saving ? '保存中…' : `${total} 项待保存`}</span>
      <div className="sb-items" title={pendingDescriptions().join('\n')}>
        {saving
          ? '正在调用批量保存接口…'
          : saveError
            ? `接口失败：${saveError.message}（本地改动已保留，可直接重试）`
            : saveResult && !saveResult.ok
              ? `部分条目保存失败（${saveResult.failures.length} 条），其余已入库；失败条目仍保留在本地`
              : pendingDescriptions().slice(0, 4).join('；') + (total > 4 ? ` 等 ${total} 项` : '')}
      </div>
      {lastRequestSeq && <span className="sb-seq" title="请求序号：重复提交时服务端按此幂等去重">seq: {lastRequestSeq}</span>}

      {saveError && (
        <button className="btn primary" onClick={() => useCalendarStore.getState().retrySave()} disabled={saving}>
          {saving ? <span className="spinner" /> : '重试保存'}
        </button>
      )}
      {saveResult && !saveResult.ok && (
        <>
          <button className="btn sm" onClick={() => setShowFailDetail((v) => !v)}>
            {showFailDetail ? '收起失败详情' : '查看失败条目'}
          </button>
          <button className="btn primary" onClick={() => useCalendarStore.getState().retrySave()} disabled={saving}>
            {saving ? <span className="spinner" /> : '重试失败条目'}
          </button>
        </>
      )}
      {!saveError && !(saveResult && !saveResult.ok) && (
        <button className="btn primary" onClick={() => saveAll()} disabled={saving}>
          {saving ? <span className="spinner" /> : '批量保存'}
        </button>
      )}
      <button className="btn ghost sm" onClick={discardDrafts} disabled={saving}>
        丢弃本地改动
      </button>

      {showFailDetail && saveResult?.failures?.length > 0 && (
        <div className="fail-list" style={{ position: 'absolute', bottom: '64px', right: 22, width: 'min(560px, 92vw)' }}>
          {saveResult.failures.map((f, i) => (
            <div className="fl-item" key={i}>
              <b>
                {f.day ? `${f.day} ` : ''}
                {f.plotNo ? `地块${f.plotNo} ` : ''}
                {f.taskType ? `「${f.taskType}」` : ''}
              </b>
              [{f.reason}] {f.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
