// 纯函数单元测试：时区、重复展开、冲突检测
import assert from 'node:assert'
import { wallToUtc, zonedParts, startOfWeekUtc, weekDays, dayKey, isTomorrowLocal, addDaysUtc } from '../src/lib/datetime.js'
import { expandOccurrences, describeRecurrence } from '../src/lib/recurrence.js'
import { detectConflicts, findLiveConflicts } from '../src/lib/conflicts.js'

let pass = 0
const t = (name, fn) => { fn(); pass++; console.log(`  ✅ ${name}`) }

// —— 时区：墙钟与 UTC 互转 ——
t('上海墙钟 09:00 → UTC 01:00', () => {
  const utc = wallToUtc(2026, 12, 7, 9, 0, 'Asia/Shanghai')
  assert.equal(new Date(utc).toISOString(), '2026-12-07T01:00:00.000Z')
})
t('同一 UTC 时刻换时区渲染：上海 09:00 = 乌鲁木齐 07:00', () => {
  const utc = wallToUtc(2026, 12, 7, 9, 0, 'Asia/Shanghai')
  const sh = zonedParts(utc, 'Asia/Shanghai')
  const uq = zonedParts(utc, 'Asia/Urumqi')
  assert.equal(sh.hour, 9)
  assert.equal(uq.hour, 7)
  assert.equal(uq.day, sh.day)
})
t('UTC 时区下墙钟就是 UTC', () => {
  const utc = wallToUtc(2026, 12, 7, 9, 0, 'UTC')
  assert.equal(new Date(utc).toISOString(), '2026-12-07T09:00:00.000Z')
})
t('周一锚点：2026-12-09(周三) 的周一是 12-07（按上海时区）', () => {
  const anchor = Date.parse('2026-12-09T06:00:00Z')
  const mon = startOfWeekUtc(anchor, 'Asia/Shanghai')
  assert.equal(dayKey(mon, 'Asia/Shanghai'), '2026-12-07')
})
t('weekDays 按果园时区自然日推进 7 天', () => {
  const mon = wallToUtc(2026, 12, 7, 0, 0, 'Asia/Shanghai')
  const days = weekDays(mon, 'Asia/Shanghai')
  assert.equal(days.length, 7)
  assert.equal(dayKey(days[6], 'Asia/Shanghai'), '2026-12-13')
})
t('addDaysUtc 跨月正确', () => {
  const d = addDaysUtc(wallToUtc(2026, 12, 31, 0, 0, 'Asia/Shanghai'), 1, 'Asia/Shanghai')
  assert.equal(dayKey(d, 'Asia/Shanghai'), '2027-01-01')
})

// —— 重复展开 ——
const baseJob = {
  id: 'j1', seriesId: 's1',
  resourceId: 'sprayer-01', plotNo: 'A1', taskType: '打药', operator: '王', productName: '药',
  dose: 10, doseUnit: 'L', note: '',
  startUtc: '2026-12-07T01:00:00.000Z', endUtc: '2026-12-07T04:00:00.000Z',
  recurrence: { freq: 'weekly', interval: 1, untilUtc: '2026-12-28T04:00:00.000Z' }
}
t('周重复展开 4 次（含首尾窗口裁剪）', () => {
  const occ = expandOccurrences([baseJob], Date.parse('2026-12-01T00:00:00Z'), Date.parse('2027-01-05T00:00:00Z'), 'Asia/Shanghai')
  assert.equal(occ.length, 4)
  assert.deepEqual(occ.map((o) => o.startUtc.slice(0, 10)), ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
})
t('每 3 天重复展开', () => {
  const job = { ...baseJob, id: 'j2', recurrence: { freq: 'days', interval: 3, untilUtc: '2026-12-20T04:00:00.000Z' } }
  const occ = expandOccurrences([job], Date.parse('2026-12-01'), Date.parse('2027-01-01'), 'Asia/Shanghai')
  assert.deepEqual(occ.map((o) => o.startUtc.slice(0, 10)), ['2026-12-07', '2026-12-10', '2026-12-13', '2026-12-16', '2026-12-19'])
})
t('单次例外覆盖该次，其余重复不动', () => {
  const exception = {
    id: 'ex1', resourceId: 'sprayer-02', plotNo: 'A1', taskType: '打药', operator: '陈', productName: '药2',
    dose: 5, doseUnit: 'L', note: '', startUtc: '2026-12-14T02:00:00.000Z', endUtc: '2026-12-14T05:00:00.000Z',
    recurrence: null, exceptionOf: 'j1', exceptionOfStartUtc: '2026-12-14T01:00:00.000Z'
  }
  const occ = expandOccurrences([baseJob, exception], Date.parse('2026-12-01'), Date.parse('2027-01-05'), 'Asia/Shanghai')
  assert.equal(occ.length, 4)
  const second = occ.find((o) => o.startUtc.slice(0, 10) === '2026-12-14')
  assert.equal(second.isException, true)
  assert.equal(second.resourceId, 'sprayer-02')
  assert.equal(second.operator, '陈')
  const first = occ.find((o) => o.startUtc.slice(0, 10) === '2026-12-07')
  assert.equal(first.isException, false)
})
t('cancelled 例外让该次消失，系列其余保留', () => {
  const cancel = {
    id: 'ex2', resourceId: 'sprayer-01', plotNo: 'A1', taskType: '打药', operator: '王', productName: '药',
    dose: 10, doseUnit: 'L', note: '', startUtc: baseJob.startUtc, endUtc: baseJob.endUtc,
    recurrence: null, status: 'cancelled', exceptionOf: 'j1', exceptionOfStartUtc: '2026-12-14T01:00:00.000Z'
  }
  const occ = expandOccurrences([baseJob, cancel], Date.parse('2026-12-01'), Date.parse('2027-01-05'), 'Asia/Shanghai')
  assert.equal(occ.length, 3)
  assert.ok(!occ.some((o) => o.startUtc.slice(0, 10) === '2026-12-14'))
})
t('重复规则中文描述', () => {
  assert.match(describeRecurrence({ freq: 'weekly', interval: 1, untilUtc: '2026-12-28T04:00:00.000Z' }, 'Asia/Shanghai'), /每周重复/)
  assert.match(describeRecurrence({ freq: 'days', interval: 3, untilUtc: null }, 'Asia/Shanghai'), /每 3 天重复/)
  assert.equal(describeRecurrence(null, 'Asia/Shanghai'), '单次作业')
})

// —— 冲突检测 ——
const mkOcc = (id, resourceId, plotNo, s, e, extra = {}) => ({
  occurrenceId: id, jobId: id, resourceId, plotNo, taskType: '打药', operator: 'x', productName: 'p',
  dose: 1, doseUnit: 'L', startMs: Date.parse(s), endMs: Date.parse(e), localDayKey: s.slice(0, 10),
  resourceName: resourceId, resourceType: 'sprayer', resourceTypeName: '打药机', ...extra
})
t('同机械同时段两块地 → 硬冲突并标红双方', () => {
  const occs = [
    mkOcc('a', 'sprayer-01', 'A1', '2026-12-10T02:00:00Z', '2026-12-10T05:00:00Z'),
    mkOcc('b', 'sprayer-01', 'B2', '2026-12-10T03:00:00Z', '2026-12-10T06:00:00Z')
  ]
  const { conflictIds, groups } = detectConflicts(occs)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].severity, 'hard')
  assert.equal(conflictIds.size, 2)
  assert.match(groups[0].reason, /A1/)
  assert.match(groups[0].reason, /B2/)
  assert.match(groups[0].reason, /重叠 120 分钟/)
})
t('相邻不重叠（首尾相接）不算冲突', () => {
  const occs = [
    mkOcc('a', 'sprayer-01', 'A1', '2026-12-10T02:00:00Z', '2026-12-10T05:00:00Z'),
    mkOcc('b', 'sprayer-01', 'B2', '2026-12-10T05:00:00Z', '2026-12-10T07:00:00Z')
  ]
  assert.equal(detectConflicts(occs).groups.length, 0)
})
t('不同机械同时段作业不冲突', () => {
  const occs = [
    mkOcc('a', 'sprayer-01', 'A1', '2026-12-10T02:00:00Z', '2026-12-10T05:00:00Z'),
    mkOcc('b', 'sprayer-02', 'A1', '2026-12-10T02:00:00Z', '2026-12-10T05:00:00Z')
  ]
  // 同地块并行 → 仅 1 条软冲突，无硬冲突
  const { groups } = detectConflicts(occs)
  assert.equal(groups.filter((g) => g.severity === 'hard').length, 0)
  assert.equal(groups.filter((g) => g.severity === 'soft').length, 1)
})
t('拖动实时检测 findLiveConflicts 给出占用方与原因', () => {
  const fixed = mkOcc('b', 'sprayer-01', 'B2', '2026-12-10T03:00:00Z', '2026-12-10T06:00:00Z')
  const moving = mkOcc('a', 'sprayer-01', 'A1', '2026-12-10T02:30:00Z', '2026-12-10T04:30:00Z')
  const hits = findLiveConflicts(moving, [fixed, moving])
  assert.equal(hits.length, 1)
  assert.match(hits[0].reason, /B2/)
})
t('拖到空闲时段无实时冲突', () => {
  const fixed = mkOcc('b', 'sprayer-01', 'B2', '2026-12-10T03:00:00Z', '2026-12-10T06:00:00Z')
  const moving = mkOcc('a', 'sprayer-01', 'A1', '2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z')
  assert.equal(findLiveConflicts(moving, [fixed, moving]).length, 0)
})

// —— 明日提醒 ——
t('isTomorrowLocal 按果园时区判定，不按 UTC', () => {
  // 上海时间 12-08 凌晨 00:30 = UTC 12-07 16:30；对“上海的现在 12-07 上午”而言它是明天
  const nowSh = wallToUtc(2026, 12, 7, 10, 0, 'Asia/Shanghai')
  const tomorrowJob = wallToUtc(2026, 12, 8, 8, 0, 'Asia/Shanghai')
  assert.equal(isTomorrowLocal(tomorrowJob, nowSh, 'Asia/Shanghai'), true)
  const todayJob = wallToUtc(2026, 12, 7, 23, 0, 'Asia/Shanghai')
  assert.equal(isTomorrowLocal(todayJob, nowSh, 'Asia/Shanghai'), false)
})

console.log(`\n纯函数测试：${pass} 项全部通过`)
