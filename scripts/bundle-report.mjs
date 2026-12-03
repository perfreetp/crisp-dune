// 构建产物体积分析：读取 web/dist/manifest.json，统计每个 chunk 的原始/gzip 体积，
// 分类为路由懒加载 / 公共依赖 / 入口 / 共享组件，输出 web/public 与 web/dist 的 bundle-stats.json
// 供首页「构建产物体积排行」面板消费。
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const webDir = join(root, 'web')
const distDir = join(webDir, 'dist')
const publicDir = join(webDir, 'public')

const ROUTE_META = {
  HomeView: { route: '/', label: '工作台首页' },
  FormulaLibraryView: { route: '/formulas', label: '配方库（虚拟滚动）' },
  FormulaEditorView: { route: '/formulas/new · /:id/edit', label: '配方编辑（建单/配比/工艺）' },
  FormulaDetailView: { route: '/formulas/:id', label: '配方详情（审核操作）' },
  QcReviewView: { route: '/qc', label: '品控审核队列' },
  DeliveryListView: { route: '/deliveries', label: '交付记录（虚拟滚动）' },
  DeliveryDetailView: { route: '/deliveries/:id', label: '交付单详情（客户确认）' },
  NotFoundView: { route: '*', label: '404 页面' },
}

function kb(buf) { return Math.round((buf.length / 1024) * 10) / 10 }
function gzipKb(file) {
  try { return kb(gzipSync(readFileSync(file), { level: 9 })) } catch { return null }
}

const manifestCandidates = [join(distDir, '.vite', 'manifest.json'), join(distDir, 'manifest.json')]
const manifestPath = manifestCandidates.find((p) => existsSync(p))
if (!manifestPath) {
  console.error('[bundle-report] 未找到构建 manifest（dist/.vite/manifest.json 或 dist/manifest.json），请先运行 web 构建（npm run build）')
  process.exit(1)
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const chunks = []
const cssMap = new Map() // css file -> kb

// 先统计所有 CSS
const assetsDir = join(distDir, 'assets')
if (existsSync(assetsDir)) {
  for (const f of readdirSync(assetsDir)) {
    if (f.endsWith('.css')) {
      const fp = join(assetsDir, f)
      cssMap.set(`assets/${f}`, { rawKb: kb(readFileSync(fp)), gzipKb: gzipKb(fp) })
    }
  }
}

for (const [key, entry] of Object.entries(manifest)) {
  const file = entry.file
  if (!file || !file.endsWith('.js')) continue
  const abs = join(distDir, file)
  if (!existsSync(abs)) continue
  const base = basename(file).replace(/-[A-Za-z0-9_]{8,}\.(js)$/, '')
  const rawKb = kb(readFileSync(abs))
  const gz = gzipKb(abs)

  let kind = 'shared'
  let name = base
  let label = `共享模块 · ${base}`
  let route = ''

  const viewMatch = Object.keys(ROUTE_META).find((v) => key.includes(`views/${v}.vue`) || base.startsWith(v))
  if (viewMatch) {
    kind = 'route'
    name = viewMatch
    label = ROUTE_META[viewMatch].label
    route = ROUTE_META[viewMatch].route
  } else if (base.startsWith('vendor-vue') || key.includes('vendor-vue')) {
    kind = 'vendor'; name = 'vendor-vue'; label = 'Vue 3 + Vue Router + Pinia 公共依赖'
  } else if (base.startsWith('vendor-common') || key.includes('vendor-common')) {
    kind = 'vendor'; name = 'vendor-common'; label = '第三方公共依赖'
  } else if (entry.isEntry || key === 'index.html' || key.endsWith('main.js')) {
    kind = 'entry'; name = 'index'; label = '应用入口 main.js（Pinia / Router / 全局样式引导）'
  }

  const cssKb = (entry.css || []).reduce((s, c) => s + (cssMap.get(c)?.rawKb || 0), 0)
  chunks.push({
    name, label, kind, route,
    file, rawKb, gzipKb: gz,
    cssKb: Math.round(cssKb * 10) / 10,
  })
}

// 同 name 去重（理论上一个 chunk 一条 manifest）
const seen = new Set()
const deduped = chunks.filter((c) => {
  const k = c.file
  if (seen.has(k)) return false
  seen.add(k); return true
})

const byKind = (k) => deduped.filter((c) => c.kind === k)
const sum = (arr, f) => Math.round(arr.reduce((s, c) => s + (c[f] || 0), 0) * 10) / 10

const entryChunk = byKind('entry')[0]
const vendorChunks = byKind('vendor')
const homeChunk = deduped.find((c) => c.name === 'HomeView')
const entryCssKb = Object.entries(cssMap)
  .filter(([f]) => manifest['index.html']?.css?.includes(f) || f.includes('index'))
  .reduce((s, [, v]) => s + v.rawKb, 0)

const stats = {
  generatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
  generator: 'scripts/bundle-report.mjs',
  note: '体积为本地构建产物实测；gzip 为 level-9 估算；路由 chunk 仅在访问对应路由时加载',
  summary: {
    totalJsKb: sum(deduped, 'rawKb'),
    totalJsGzipKb: sum(deduped, 'gzipKb'),
    totalCssKb: Math.round([...cssMap.values()].reduce((s, v) => s + v.rawKb, 0) * 10) / 10,
    entryJsKb: entryChunk?.rawKb || 0,
    entryGzipKb: entryChunk?.gzipKb || 0,
    vendorKb: sum(vendorChunks, 'rawKb'),
    vendorGzipKb: sum(vendorChunks, 'gzipKb'),
    routeCount: byKind('route').length,
    routeKb: sum(byKind('route'), 'rawKb'),
    routeGzipKb: sum(byKind('route'), 'gzipKb'),
    // 首屏（工作台）需要的 JS：入口 + 公共依赖 + HomeView 路由 chunk
    firstScreenGzipKb: Math.round(((entryChunk?.gzipKb || 0) + sum(vendorChunks, 'gzipKb') + (homeChunk?.gzipKb || 0)) * 10) / 10,
    firstScreenRawKb: Math.round(((entryChunk?.rawKb || 0) + sum(vendorChunks, 'rawKb') + (homeChunk?.rawKb || 0)) * 10) / 10,
    entryCssKb: Math.round(entryCssKb * 10) / 10,
  },
  chunks: deduped.sort((a, b) => (b.gzipKb || 0) - (a.gzipKb || 0)),
  css: [...cssMap.entries()].map(([file, v]) => ({ file, ...v })),
}

mkdirSync(publicDir, { recursive: true })
writeFileSync(join(publicDir, 'bundle-stats.json'), JSON.stringify(stats, null, 2), 'utf8')
writeFileSync(join(distDir, 'bundle-stats.json'), JSON.stringify(stats, null, 2), 'utf8')

console.log('\n[bundle-report] 产物体积排行（gzip）：')
for (const c of stats.chunks) {
  console.log(`  ${c.kind.padEnd(7)} ${c.name.padEnd(22)} raw ${String(c.rawKb).padStart(8)} KB  gzip ${String(c.gzipKb).padStart(7)} KB  ${c.file}`)
}
console.log(`\n[bundle-report] 首屏初始 JS(gzip) ≈ ${stats.summary.firstScreenGzipKb} KB；路由 chunk ${stats.summary.routeCount} 个，合计 gzip ${stats.summary.routeGzipKb} KB`)
console.log('[bundle-report] 已写入 web/public/bundle-stats.json 与 web/dist/bundle-stats.json\n')
