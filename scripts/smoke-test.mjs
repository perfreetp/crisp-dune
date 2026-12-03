// 接口冒烟测试：周拉取、批量保存幂等、故障注入重试、部分失败条目定位
const BASE = 'http://localhost:8797'
let pass = 0
let fail = 0
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name} ${extra}`) }
}
const j = async (path, opts = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(opts.seq ? { 'X-Request-Seq': opts.seq } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}

const now = new Date()
const mon = new Date(now)
mon.setUTCDate(now.getUTCDate() - ((now.getUTCDay() + 6) % 7))
mon.setUTCHours(0, 0, 0, 0)
const from = new Date(mon).toISOString()
const to = new Date(mon.getTime() + 7 * 86400000 - 1).toISOString()

console.log('① 基础数据')
const r = await j('/api/resources')
ok('资源台账 11 项', r.json.data.length === 11, `got ${r.json.data?.length}`)
const pool = await j('/api/pool-tasks')
ok('待排作业池 4 项', pool.json.data.length === 4)
const settings = await j('/api/settings')
ok('默认时区 Asia/Shanghai', settings.json.data.orchardTimeZone === 'Asia/Shanghai')

console.log('② 按周增量拉取')
const week = await j(`/api/jobs?from=${from}&to=${to}&weekKey=test-w1`)
ok('本周返回作业定义', week.json.data.length >= 8, `got ${week.json.data?.length}`)
const recurring = week.json.data.filter((x) => x.recurrence)
ok('含周/按日重复定义', recurring.some((x) => x.recurrence.freq === 'weekly') && recurring.some((x) => x.recurrence.freq === 'days'))

console.log('③ 批量保存 + 请求序号幂等')
const seq = `seq-test-${Date.now()}`
const validJob = {
  resourceId: 'sprayer-02', plotNo: 'C1', taskType: '施肥', operator: '测试机手',
  productName: '测试肥料', dose: 25, doseUnit: 'kg',
  startUtc: new Date(mon.getTime() + 2 * 86400000 + 3600000).toISOString(),
  endUtc: new Date(mon.getTime() + 2 * 86400000 + 3 * 3600000).toISOString()
}
const badJob = { resourceId: 'sprayer-02', plotNo: '', taskType: '打药', operator: '', productName: '', dose: -3, startUtc: 'x', endUtc: 'y' }
const b1 = await j('/api/jobs/batch', { method: 'POST', seq, body: { ops: [{ op: 'insert', job: validJob }, { op: 'insert', job: badJob }] } })
ok('部分失败返回 207', b1.status === 207, `got ${b1.status}`)
ok('成功 1 条', b1.json.data.results.length === 1)
ok('失败 1 条且带日期/地块/原因', b1.json.data.failures.length === 1 && b1.json.data.failures[0].reason === 'VALIDATION')
console.log('     失败原因原文:', b1.json.data.failures[0].message)
const savedId = b1.json.data.results[0].id

// 同 requestSeq 重放 → 幂等，返回缓存，不产生第二条
const b2 = await j('/api/jobs/batch', { method: 'POST', seq, body: { ops: [{ op: 'insert', job: validJob }, { op: 'insert', job: badJob }] } })
ok('重复请求序号命中幂等缓存', b2.json.data.results.length === 1 && b2.json.data.results[0].id === savedId)
const week2 = await j(`/api/jobs?from=${from}&to=${to}&weekKey=test-w1`)
ok('重放未产生重复作业', week2.json.data.filter((x) => x.id === savedId).length === 1)

console.log('④ 故障注入 → 500 → 关闭后重试成功（本地改动由前端保留）')
await j('/api/_debug/fail', { method: 'POST', body: { mode: 'once', target: 'batch' } })
const f1 = await j('/api/jobs/batch', { method: 'POST', seq: `seq-fail-${Date.now()}`, body: { ops: [] } })
ok('故障注入下一次保存返回 500', f1.status === 500 && f1.json.error.code === 'SIMULATED_FAILURE')
const f2 = await j('/api/jobs/batch', { method: 'POST', seq: `seq-ok-${Date.now()}`, body: { ops: [] } })
ok('故障仅一次，随后恢复 200', f2.status === 200 && f2.json.data.allSuccess === true)

console.log('⑤ 时区设置更新')
const s2 = await j('/api/settings', { method: 'PUT', body: { orchardTimeZone: 'Asia/Urumqi' } })
ok('时区可更新为 Asia/Urumqi', s2.json.data.orchardTimeZone === 'Asia/Urumqi')
await j('/api/settings', { method: 'PUT', body: { orchardTimeZone: 'Asia/Shanghai' } })

console.log('⑥ 待排池任务排期后删除')
const del = await j(`/api/pool-tasks/${pool.json.data[0].id}`, { method: 'DELETE' })
ok('池任务可删除', del.status === 200)
const pool2 = await j('/api/pool-tasks')
ok('池任务减少 1 项', pool2.json.data.length === 3)

console.log('⑦ 重置演示数据')
const reset = await j('/api/_debug/reset', { method: 'POST', body: {} })
ok('重置成功', reset.json.data.reset === true && reset.json.data.jobs >= 8)

console.log(`\n结果：${pass} 通过，${fail} 失败`)
process.exit(fail ? 1 : 0)
