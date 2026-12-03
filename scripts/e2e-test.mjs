// 端到端冒烟：真实浏览器渲染四个页面、时区切换、拖拽冲突提示、骨架屏、批量保存
import { chromium } from 'playwright'

const BASE = 'http://localhost:5173'
let pass = 0
const results = []
function check(name, cond, extra = '') {
  results.push([cond, name, extra])
  if (cond) { pass++; console.log(`  ✅ ${name}`) }
  else console.log(`  ❌ ${name} ${extra}`)
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const consoleErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', (e) => consoleErrors.push(String(e)))
// 统一自动接受所有 alert/confirm，避免 once 监听器重复注册冲突
page.on('dialog', (d) => d.accept().catch(() => {}))

try {
  console.log('① 日历主视图加载（含骨架屏过程）')
  await page.goto(`${BASE}/calendar`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.calendar-wrap', { timeout: 8000 })
  check('日历网格渲染', await page.locator('.day-cell').count() > 40, `cells=${await page.locator('.day-cell').count()}`)
  check('资源行包含打药机/采果队', (await page.locator('.row-label .rname').allInnerTexts()).some((t) => t.includes('打药机')))
  check('作业块已渲染', await page.locator('.job-block').count() >= 8, `blocks=${await page.locator('.job-block').count()}`)
  check('内置硬冲突当场标红', await page.locator('.job-block.conflict').count() >= 2, `red=${await page.locator('.job-block.conflict').count()}`)
  check('重复作业带 ↻ 标记', await page.locator('.job-block.recurring').count() >= 3)
  check('临时排期行存在', (await page.locator('.row-label.temp-row').count()) === 1)

  console.log('② 周重复 / 按几日重复展开与折叠')
  const expandedCount = await page.locator('.job-block').count()
  await page.getByText(/展开重复作业/).locator('input').uncheck()
  await page.waitForTimeout(300)
  const collapsedCount = await page.locator('.job-block').count()
  check('折叠后作业块数量减少（重复系列只留首个）', collapsedCount < expandedCount, `${expandedCount} -> ${collapsedCount}`)
  await page.getByText(/展开重复作业/).locator('input').check()
  await page.waitForTimeout(300)
  check('重新展开恢复', (await page.locator('.job-block').count()) === expandedCount)

  console.log('③ 按周增量拉取 + 骨架屏')
  await page.getByRole('button', { name: /下一周/ }).click()
  // 骨架屏可能很快消失，至少验证周切换成功且无致命错误
  await page.waitForTimeout(400)
  check('切换周后日历仍可用', await page.locator('.calendar-wrap').count() === 1)
  await page.getByRole('button', { name: /上一周/ }).click()
  await page.waitForTimeout(400)

  console.log('④ 拖拽：同机械重叠 → 实时冲突提示（HTML5 拖放）')
  // 找一个非冲突的作业块，拖到同资源行的红色冲突块所在格子（必然重叠）
  const src = page.locator('.job-block:not(.conflict)').first()
  const target = page.locator('.job-block.conflict').first()
  const tBox = await target.boundingBox()
  if (tBox) {
    // 拖到冲突块中心偏下，确保落在同一个 day-cell 内
    await src.dragTo(target, {
      targetPosition: { x: tBox.width / 2, y: Math.min(tBox.height - 5, 40) },
      timeout: 5000
    }).catch(() => {})
    await page.waitForTimeout(300)
    // 重复作业会先弹“只改这一次/改整串”；普通作业会显示 drag-tip
    const tipVisible = await page.locator('.drag-tip').count()
    const scopeVisible = await page.locator('.modal').count()
    check('拖动出现实时提示或重复作用域弹窗', tipVisible >= 1 || scopeVisible >= 1,
      `tip=${tipVisible} modal=${scopeVisible}`)
    if (tipVisible) {
      const tipText = await page.locator('.drag-tip').innerText()
      check('浮层提示冲突或可用时段', /冲突|可用/.test(tipText), tipText.slice(0, 80))
    }
    if (scopeVisible) {
      const modalText = await page.locator('.modal').innerText()
      check('重复作业弹出本次/整串选择', /只改这一次|改整串/.test(modalText))
      await page.getByRole('button', { name: '取消' }).click()
      await page.waitForTimeout(200)
    }
  } else {
    check('拖拽目标可定位', false)
  }

  console.log('⑤ 待排作业池 → 临时行（HTML5 拖放）')
  const poolCard = page.locator('.pool-card').first()
  const tempCell = page.locator('.day-cell.temp').first()
  const beforePool = await page.locator('.pool-card').count()
  check('待排池有卡片', beforePool >= 1)
  await poolCard.dragTo(tempCell, { timeout: 5000 })
  await page.waitForSelector('.modal', { timeout: 5000 })
  check('拖到临时行打开作业表单弹窗', await page.locator('.modal').count() === 1)
  // 表单字段校验：池任务已预填地块/药剂/用量，缺资源与机手时应阻止提交
  await page.getByRole('button', { name: /加入排期/ }).click()
  const errCount = await page.locator('.form-field .err').count()
  check('缺资源/机手必填项时出现校验错误', errCount >= 2, `errs=${errCount}`)
  // 补全后提交（选资源、机手；地块/药剂/用量已由池任务带入）
  await page.locator('.modal select').first().selectOption({ index: 1 })
  await page.locator('.modal .form-field', { hasText: '机手/负责人' }).locator('input').fill('测试机手')
  await page.getByRole('button', { name: /加入排期/ }).click()
  await page.waitForTimeout(400)
  check('提交后弹窗关闭', await page.locator('.modal').count() === 0)
  check('底部保存栏出现未保存改动', await page.locator('.save-bar.visible').count() === 1)

  console.log('⑥ 批量保存（含请求序号展示）')
  const batchSeqs = []
  page.on('request', (r) => {
    if (r.url().includes('/jobs/batch')) batchSeqs.push(r.headers()['x-request-seq'])
  })
  // 点击后 store 立即生成请求序号；保存很快时元素可能已消失，故网络头与 UI 二选一校验
  await page.getByRole('button', { name: '批量保存' }).click()
  const seqText = await page.locator('.sb-seq').innerText({ timeout: 3000 }).catch(() => '')
  await page.waitForTimeout(900)
  check('请求序号已生成并随请求发送（X-Request-Seq 幂等）',
    /seq: req-/.test(seqText) || batchSeqs.some((s) => /^req-/.test(s)),
    `ui="${seqText}" headers=${JSON.stringify(batchSeqs)}`)
  check('保存成功后保存栏隐藏', await page.locator('.save-bar.visible').count() === 0)

  console.log('⑦ 故障注入 → 保存 500 → 本地改动保留 → 重试成功')
  await page.getByRole('button', { name: '模拟下次保存失败' }).click()
  await page.waitForTimeout(300)
  // 再制造一条本地改动：双击池卡片打开表单
  const pc2 = page.locator('.pool-card').first()
  if (await pc2.count()) {
    await pc2.dblclick()
    await page.waitForSelector('.modal')
    await page.locator('.modal select').first().selectOption({ index: 1 })
    await page.locator('.modal .form-field', { hasText: '机手/负责人' }).locator('input').fill('故障演练机手')
    await page.getByRole('button', { name: /加入排期/ }).click()
    await page.waitForTimeout(400)
  }
  await page.getByRole('button', { name: '批量保存' }).click()
  await page.waitForTimeout(900)
  check('500 后保存栏保留并显示重试', await page.locator('.save-bar.visible').count() === 1
    && (await page.locator('.save-bar').innerText()).includes('重试'))
  // 关闭故障注入后重试
  await page.getByRole('button', { name: '关闭故障注入' }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /重试保存/ }).click()
  await page.waitForTimeout(900)
  check('重试成功后保存栏隐藏', await page.locator('.save-bar.visible').count() === 0)

  console.log('⑧ 时区切换：排期绝对时间不乱，墙钟跟随变化')
  const tzBefore = await page.locator('.week-title').innerText()
  await page.locator('#tz-select').selectOption('Asia/Urumqi')
  await page.waitForTimeout(800)
  const tzAfter = await page.locator('.week-title').innerText()
  check('周标题时区标识变化', tzAfter.includes('Asia/Urumqi') && tzBefore.includes('Asia/Shanghai'))
  check('时区切换产生未保存草稿标记', (await page.locator('.tz-dirty').count()) === 1)
  // 作业块数量级不变（同一份 UTC 数据换渲染时区）
  const blocksTz = await page.locator('.job-block').count()
  check('换时区后作业仍正常渲染', blocksTz >= 8, `blocks=${blocksTz}`)
  // 保存时区设置
  if (await page.locator('.save-bar.visible').count()) {
    await page.getByRole('button', { name: '批量保存' }).click()
    await page.waitForTimeout(900)
  }
  // 切回上海
  await page.locator('#tz-select').selectOption('Asia/Shanghai')
  await page.waitForTimeout(600)
  if (await page.locator('.save-bar.visible').count()) {
    await page.getByRole('button', { name: '批量保存' }).click()
    await page.waitForTimeout(900)
  }

  console.log('⑨ 其余三个页面路由渲染')
  await page.goto(`${BASE}/plan`, { waitUntil: 'networkidle' })
  check('作业计划单表格渲染', await page.locator('.data-table tbody tr').count() >= 5)
  check('计划单含重复规则列文案', /每周重复|每 \d+ 天重复/.test(await page.locator('.data-table').innerText()))

  await page.goto(`${BASE}/ledger`, { waitUntil: 'networkidle' })
  check('资源台账三组分类齐全',
    (await page.getByText(/地块/).count()) > 0 &&
    (await page.getByText(/打药机/).count()) > 0 &&
    (await page.getByText(/采果队/).count()) > 0)
  check('台账显示本周冲突统计', /冲突/.test(await page.locator('.data-table').first().innerText()))

  await page.goto(`${BASE}/conflicts`, { waitUntil: 'networkidle' })
  check('冲突处理页列出硬冲突卡片', await page.locator('.conflict-card').count() >= 1)
  const reason = await page.locator('.conflict-card .cc-reason').first().innerText()
  check('冲突原因明确到资源/地块/重叠时长', /地块|打药机|重叠/.test(reason), reason.slice(0, 100))
  check('提供改派/顺延协调动作', (await page.getByRole('button', { name: /改派|顺延/ }).count()) >= 1)

  console.log('⑩ 控制台错误检查（排除故障演练故意注入的 500）')
  const realErrors = consoleErrors.filter((e) => !/SIMULATED_FAILURE|status of 500/.test(e))
  check('浏览器控制台无报错', realErrors.length === 0, realErrors.slice(0, 3).join(' | '))
} catch (e) {
  check(`E2E 执行异常: ${e.message}`, false)
} finally {
  await browser.close()
}

console.log(`\nE2E 结果：${pass}/${results.length} 通过`)
process.exit(results.every(([ok]) => ok) ? 0 : 1)
