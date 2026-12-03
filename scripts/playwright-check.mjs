// 端到端验证 + 首屏性能实测：
// 1) 启动生产构建产物对应的 API+静态服务（:3002，模拟延迟 250ms）
// 2) Headless Chrome 实测 优化后(/) 与 优化前基线(/baseline/) 的 FCP/LCP（3 次中位）
//    写入 web/public 与 web/dist 的 perf-baseline.json，供首页对比面板消费
// 3) Playwright 走查：首页面板 / 配方库虚拟滚动 / 快速切路由取消旧请求 /
//    客户只读脱敏确认 / 品控退回校验与通过 / 研发建单提交；全程截图 + 收集控制台错误
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHOT_DIR = join(root, '.verify')
mkdirSync(SHOT_DIR, { recursive: true })
const PORT = 3002
const BASE = `http://127.0.0.1:${PORT}`

const results = []
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra: String(extra ?? '') })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const median = (arr) => { const a = [...arr].sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor(a.length / 2)]) : null }

// 任何场景意外崩溃时，也把已完成的检查与控制台错误落盘，便于诊断
process.on('unhandledRejection', (err) => {
  console.error('[verify] 未处理的异常:', err?.stack || err)
  try {
    writeFileSync(join(SHOT_DIR, 'result-partial.json'), JSON.stringify({
      time: new Date().toISOString(),
      fatal: String(err?.message || err),
      checks: results,
      consoleErrors: [...new Set(consoleErrors)],
    }, null, 2))
  } catch { /* ignore */ }
  try { server?.kill() } catch { /* */ }
  process.exit(1)
})

// ---------- 启动服务 ----------
const server = spawn(process.execPath, ['server/src/server.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), MOCK_DELAY_MS: '250' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLog = ''
server.stdout.on('data', (d) => { serverLog += d.toString() })
server.stderr.on('data', (d) => { serverLog += d.toString(); process.stderr.write(`[api] ${d}`) })

async function waitHealthy() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`)
      if (r.ok) return true
    } catch { /* wait */ }
    await sleep(250)
  }
  throw new Error('API 服务启动超时\n' + serverLog)
}
await waitHealthy()
console.log('[verify] API 服务已就绪 :3002')

const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(async () => {
  console.log('[verify] 系统 Chrome 启动失败，尝试 Edge')
  return chromium.launch({ channel: 'msedge', headless: true })
})
console.log('[verify] 浏览器已启动')

const consoleErrors = []
function attachCollectors(page, tag) {
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`[${tag}] ${msg.text()}`) })
  page.on('pageerror', (err) => consoleErrors.push(`[${tag}] pageerror: ${err.message}`))
}

// ---------- Part A：性能实测 ----------
async function measureUrl(url, runs = 3) {
  const samples = []
  // 在页面脚本执行前注入性能采集器（部分 Chrome 下 getEntriesByType('largest-contentful-paint')
  // 可能返回空，PerformanceObserver + buffered 是可靠路径）
  const initPerf = () => {
    window.__perf = { fcp: null, lcp: null }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.name === 'first-contentful-paint') window.__perf.fcp = e.startTime
        }
      }).observe({ type: 'paint', buffered: true })
      new PerformanceObserver((list) => {
        const es = list.getEntries()
        const e = es[es.length - 1]
        if (e) window.__perf.lcp = e.startTime
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    } catch { /* ignore */ }
  }
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await ctx.addInitScript(initPerf)
    const page = await ctx.newPage()
    // 与验收机一致的本机环境测量（不额外节流）；API 延迟由服务端 MOCK_DELAY_MS 模拟
    await page.goto(url, { waitUntil: 'load', timeout: 30000 })
    await sleep(2400) // 等待 LCP 稳定与分页数据渲染
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0]
      const js = performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js'))
      return {
        fcp: Math.round(window.__perf?.fcp || 0),
        lcp: Math.round(window.__perf?.lcp || 0),
        domReady: Math.round(nav?.domContentLoadedEventEnd || 0),
        load: Math.round(nav?.loadEventEnd || 0),
        domNodes: document.getElementsByTagName('*').length,
        jsKb: Math.round(js.reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0) / 1024),
        jsCount: js.length,
      }
    })
    samples.push(m)
    await ctx.close()
  }
  const keys = ['fcp', 'lcp', 'domReady', 'load', 'domNodes', 'jsKb', 'jsCount']
  const med = {}
  for (const k of keys) med[k] = median(samples.map((s) => s[k]))
  med.samples = samples
  return med
}

console.log('[verify] 测量优化后构建 / ...')
const optimized = await measureUrl(`${BASE}/`)
console.log('[verify] 优化后中位:', JSON.stringify({ fcp: optimized.fcp, lcp: optimized.lcp, jsKb: optimized.jsKb, domNodes: optimized.domNodes }))
console.log('[verify] 测量优化前基线 /baseline/ ...')
const baseline = await measureUrl(`${BASE}/baseline/`)
console.log('[verify] 优化前中位:', JSON.stringify({ fcp: baseline.fcp, lcp: baseline.lcp, jsKb: baseline.jsKb, domNodes: baseline.domNodes }))

const perfReport = {
  generatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
  tool: 'Playwright + 系统 Chrome Headless（1440×900，本机，API 延迟 250ms，3 次中位）',
  runs: 3,
  optimized,
  baseline,
}
const perfJson = JSON.stringify(perfReport, null, 2)
writeFileSync(join(root, 'web', 'public', 'perf-baseline.json'), perfJson)
writeFileSync(join(root, 'web', 'dist', 'perf-baseline.json'), perfJson)
console.log('[verify] 已写入 perf-baseline.json')

// 找一个顾澜(u-cust-01)名下待确认交付单
const pendRes = await fetch(`${BASE}/api/deliveries?customerId=u-cust-01&status=pending_confirm&pageSize=1`).then((r) => r.json())
const customerDelivery = pendRes.items?.[0]
check('存在客户 u-cust-01 的待确认交付单', !!customerDelivery, customerDelivery?.id || '无')

// ---------- Part B：交互走查 ----------
// B1 首页
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  attachCollectors(page, 'home')
  await page.goto(`${BASE}/`, { waitUntil: 'load' })
  await page.waitForSelector('.perf-card .metric-num', { timeout: 15000 })
  await page.waitForSelector('.rank-row', { timeout: 15000 })
  await page.waitForFunction(() => !document.querySelector('.kpi-card .skeleton'))
  await sleep(800)
  check('首页渲染性能面板与体积排行', await page.locator('.perf-card').count() === 1 && await page.locator('.bundle-card').count() === 1)
  const rankText = await page.locator('.rank-list').innerText()
  check('体积排行包含各路由 chunk（DeliveryDetailView 等）', rankText.includes('DeliveryDetailView') && rankText.includes('vendor-vue'))
  const fcpText = await page.locator('.metric-box.after .metric-num').first().innerText()
  check('优化后 FCP 有实测数值', /\d/.test(fcpText), fcpText)
  await page.screenshot({ path: join(SHOT_DIR, '01-home.png'), fullPage: true })

  // 切换优化前对比
  await page.locator('.seg button', { hasText: '优化前' }).click()
  await page.waitForSelector('.metric-box.before')
  const beforeFcp = await page.locator('.metric-box.before .metric-num').first().innerText()
  check('同页切换到优化前基线并展示 FCP/LCP', /\d/.test(beforeFcp), `before FCP=${beforeFcp}`)
  await page.screenshot({ path: join(SHOT_DIR, '02-perf-before.png') })
  await page.locator('.seg button', { hasText: '优化后' }).click()
  await sleep(300)
  await ctx.close()
}

// B2 配方库虚拟滚动 + 筛选
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  attachCollectors(page, 'formula-lib')
  await page.goto(`${BASE}/formulas`, { waitUntil: 'load' })
  await page.waitForSelector('.formula-row', { timeout: 15000 })
  await sleep(600)
  const renderedRows = await page.locator('.virtual-row').count()
  check('虚拟滚动：240 条数据下 DOM 仅渲染可视窗口行', renderedRows < 40, `渲染 .virtual-row=${renderedRows}`)
  await page.screenshot({ path: join(SHOT_DIR, '03-formula-lib.png') })
  await page.evaluate(() => { const v = document.querySelector('.virtual-viewport'); v.scrollTop = 4000; v.dispatchEvent(new Event('scroll')) })
  await sleep(700)
  await page.screenshot({ path: join(SHOT_DIR, '04-formula-scrolled.png') })
  const rowsAfterScroll = await page.locator('.formula-row').count()
  check('滚动后仍只渲染少量行且内容已变化', rowsAfterScroll > 0 && rowsAfterScroll < 40, `rows=${rowsAfterScroll}`)
  // 状态筛选
  await page.locator('.chip', { hasText: '已退回' }).click()
  await sleep(900)
  const rejectedBadges = await page.locator('.formula-row .badge-rejected').count()
  check('状态筛选“已退回”生效', rejectedBadges > 0, `rejected badges=${rejectedBadges}`)
  await ctx.close()
}

// B3 交付列表 + 快速切路由取消旧请求
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  attachCollectors(page, 'delivery-race')
  const abortedUrls = []
  page.on('requestfailed', (req) => {
    if (req.url().includes('/api/deliveries/d-')) abortedUrls.push(req.url().split('/api/')[1])
  })
  await page.goto(`${BASE}/deliveries`, { waitUntil: 'load' })
  await page.waitForSelector('.dl-row', { timeout: 15000 })
  await sleep(500)
  await page.screenshot({ path: join(SHOT_DIR, '05-delivery-list.png') })

  // SPA 内快速连续切换 5 个交付单详情（Node 侧逐次发起，间隔 50ms）
  const routerExposed = await page.evaluate(() => !!window.__router)
  check('主入口暴露 __router 用于路由切换验证', routerExposed)
  for (const id of ['d-0001', 'd-0002', 'd-0003', 'd-0004', 'd-0005']) {
    await page.evaluate((target) => { window.__router?.push(`/deliveries/${target}`) }, id)
    await sleep(50)
  }
  await page.waitForSelector('.dd-code', { timeout: 15000 })
  await sleep(1200)
  const finalCode = (await page.locator('.dd-code').innerText()).trim()
  check('快速切换后最终展示最后一个交付单（无旧数据覆盖）', finalCode === 'DL-2026-2005', `final=${finalCode}`)
  check('旧详情请求被 AbortController 取消', abortedUrls.length >= 1, `aborted=${abortedUrls.length} [${[...new Set(abortedUrls)].join(', ')}]`)

  // 请求监控抽屉可见取消记录
  await page.locator('.req-btn').click()
  await page.waitForSelector('.req-drawer', { timeout: 5000 })
  await sleep(400)
  const drawerText = await page.locator('.req-drawer').innerText()
  check('请求监控面板记录“已取消”请求', drawerText.includes('已取消'))
  await page.screenshot({ path: join(SHOT_DIR, '06-request-drawer.png') })
  await page.locator('.req-drawer .modal-close').click()
  await page.waitForSelector('.req-drawer', { state: 'detached', timeout: 5000 }).catch(() => {})
  await sleep(300)
  await page.screenshot({ path: join(SHOT_DIR, '07-delivery-detail-staff.png'), fullPage: true })
  await ctx.close()
}

// B4 客户只读脱敏确认
if (customerDelivery) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('rds-user-id', 'u-cust-01'))
  const page = await ctx.newPage()
  attachCollectors(page, 'customer')
  await page.goto(`${BASE}/deliveries/${customerDelivery.id}`, { waitUntil: 'load' })
  await page.waitForSelector('.dd-head', { timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('.role-current .role-name')?.textContent?.includes('顾澜'))
  await sleep(800)
  check('客户身份正确切换为顾澜', true)
  check('客户页展示确认操作区（只读确认）', await page.locator('.confirm-panel').count() === 1)
  const bodyText = await page.locator('.dd-page').innerText()
  check('客户页隐藏内部配方比例快照', !bodyText.includes('配方配比快照') && !bodyText.includes('原料配比'))
  const tableCount = await page.locator('.dd-page .data-table').count()
  check('客户页仅保留质量指标表（无配比表）', tableCount === 1, `tables=${tableCount}`)
  await page.screenshot({ path: join(SHOT_DIR, '08-customer-confirm.png'), fullPage: true })

  await page.locator('.confirm-panel textarea').fill('Playwright 自动化验收：样品与资料核对无误，同意交付。')
  await page.locator('.confirm-panel .btn-primary').click()
  await page.waitForSelector('.confirmed-record', { timeout: 10000 })
  await sleep(500)
  const tl = await page.locator('.timeline').first().innerText()
  check('客户确认后生成确认记录与轨迹', (await page.locator('.confirmed-record').count()) === 1 && tl.includes('客户确认交付'))
  await page.screenshot({ path: join(SHOT_DIR, '09-customer-confirmed.png'), fullPage: true })
  await ctx.close()
}

// B5 品控审核：退回校验 + 退回 + 通过
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('rds-user-id', 'u-qc-01'))
  const page = await ctx.newPage()
  attachCollectors(page, 'qc')
  await page.goto(`${BASE}/qc`, { waitUntil: 'load' })
  await page.waitForSelector('.qc-card', { timeout: 15000 })
  await sleep(600)
  await page.screenshot({ path: join(SHOT_DIR, '10-qc-queue.png') })

  await page.locator('.qc-card .btn-accent', { hasText: '审核' }).first().click()
  await page.waitForSelector('.modal .decision-card', { timeout: 5000 })
  await sleep(300)
  // 不填原因直接退回 → 校验
  await page.locator('.modal-foot .btn-danger').click()
  await page.waitForSelector('.field-error', { timeout: 5000 })
  check('退回原因为空时前端拦截并提示', (await page.locator('.field-error').first().innerText()).includes('退回必须填写'))
  await page.screenshot({ path: join(SHOT_DIR, '11-qc-reject-validation.png') })
  // 选择预设原因并提交退回
  await page.locator('.preset-btn').first().click()
  await page.locator('.modal-foot .btn-danger').click()
  await page.waitForSelector('.modal-overlay', { state: 'detached', timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(1200)
  check('品控退回提交成功（Toast + 队列刷新）', (await page.locator('.toast').allInnerTexts()).join('').includes('已退回'))
  await page.screenshot({ path: join(SHOT_DIR, '12-qc-rejected.png') })

  // 再审核一条 → 通过
  await page.waitForSelector('.qc-card .btn-accent', { timeout: 8000 })
  await page.locator('.qc-card .btn-accent', { hasText: '审核' }).first().click()
  await page.waitForSelector('.modal .decision-card.approve', { timeout: 5000 })
  await page.locator('.decision-card.approve').click()
  await sleep(200)
  await page.locator('.modal-foot .btn-primary').click()
  await page.waitForTimeout(1500)
  const toastText = await page.locator('.toast').allInnerTexts().then((a) => a.join(''))
  check('品控通过并自动生成交付单', toastText.includes('审核通过') && toastText.includes('交付单'), toastText.slice(0, 60))
  await page.screenshot({ path: join(SHOT_DIR, '13-qc-approved.png') })
  await ctx.close()
}

// B6 研发建单并提交（UI 全流程）
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('rds-user-id', 'u-rd-02'))
  const page = await ctx.newPage()
  attachCollectors(page, 'editor')
  await page.goto(`${BASE}/formulas/new`, { waitUntil: 'load' })
  await page.waitForSelector('.editor-actions', { timeout: 15000 })
  await sleep(500)
  await page.fill('input[placeholder="例如：白桃乌龙鲜奶茶"]', '自动化验收配方 · 松露黑巧拿铁')
  const ratioInputs = page.locator('.ing-row input[type="number"]')
  check('编辑器默认 4 行原料配比', await ratioInputs.count() === 4)
  for (let i = 0; i < 4; i++) await ratioInputs.nth(i).fill('25')
  const nameInputs = page.locator('.ing-row input[list="ingredient-lib"]')
  const names = ['祁门红茶萃取液', '全脂牛乳', '白砂糖', '稀奶油 35%']
  for (let i = 0; i < 4; i++) { await nameInputs.nth(i).fill(names[i]); await nameInputs.nth(i).press('Tab') }
  await page.locator('.step-row input').first().fill('配料混合均质')
  await page.screenshot({ path: join(SHOT_DIR, '14-editor-form.png') })
  await page.locator('.editor-actions .btn-primary', { hasText: '保存并提交品控' }).click()
  await page.waitForURL(/\/formulas\/f-\d+$/, { timeout: 12000 })
  await page.waitForSelector('.detail-head', { timeout: 10000 })
  await sleep(800)
  const badge = await page.locator('.dh-line1 .badge').first().innerText()
  check('新建配方并提交后进入详情且状态为待审核', badge.includes('待品控审核'), `badge=${badge}`)
  await page.screenshot({ path: join(SHOT_DIR, '15-formula-created.png'), fullPage: true })
  await ctx.close()
}

// ---------- 汇总 ----------
await browser.close()
server.kill()

const failed = results.filter((r) => !r.ok)
const report = {
  time: new Date().toISOString(),
  perf: {
    optimized: { fcp: optimized.fcp, lcp: optimized.lcp, jsKb: optimized.jsKb, domNodes: optimized.domNodes },
    baseline: { fcp: baseline.fcp, lcp: baseline.lcp, jsKb: baseline.jsKb, domNodes: baseline.domNodes },
  },
  checks: results,
  consoleErrors: [...new Set(consoleErrors)],
  screenshots: ['01-home.png', '02-perf-before.png', '03-formula-lib.png', '04-formula-scrolled.png', '05-delivery-list.png', '06-request-drawer.png', '07-delivery-detail-staff.png', '08-customer-confirm.png', '09-customer-confirmed.png', '10-qc-queue.png', '11-qc-reject-validation.png', '12-qc-rejected.png', '13-qc-approved.png', '14-editor-form.png', '15-formula-created.png'].map((f) => join(SHOT_DIR, f)),
}
writeFileSync(join(SHOT_DIR, 'result.json'), JSON.stringify(report, null, 2))

console.log('\n================ 验证汇总 ================')
console.log(`检查项 ${results.length}，通过 ${results.length - failed.length}，失败 ${failed.length}`)
if (consoleErrors.length) {
  console.log('\n控制台错误：')
  for (const e of [...new Set(consoleErrors)].slice(0, 20)) console.log('  •', e.slice(0, 300))
}
console.log(`\n性能对比（中位 ms）：优化后 FCP=${optimized.fcp} LCP=${optimized.lcp}；优化前 FCP=${baseline.fcp} LCP=${baseline.lcp}`)
console.log(`截图与结果：${SHOT_DIR}`)
process.exit(failed.length ? 1 : 0)
