import { Switch, Match } from 'solid-js'
import ScenePanel from './components/ScenePanel'
import LayerPanel from './components/LayerPanel'
import { appState, setMode, setActiveScheme, toggleSyncCamera, fitAll, setLayerVisible } from './state'
import { SCHEMES } from './data/layouts'
import { currentInterferences } from './state'
import { summarize } from './lib/analysis'

function showAllLayers() {
  for (const sid of ['A', 'B'] as const) {
    const s = SCHEMES[sid]
    setLayerVisible(sid, 'grid', true)
    setLayerVisible(sid, 'datum', true)
    setLayerVisible(sid, 'equipment', true)
    setLayerVisible(sid, 'interference', true)
    for (const r of s.robots) setLayerVisible(sid, `env:${r.id}`, true)
  }
}

export default function App() {
  const sumA = () => summarize(currentInterferences('A'))
  const sumB = () => summarize(currentInterferences('B'))

  return (
    <div class="app-shell" data-testid="app">
      <header class="app-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <i /><i /><i />
          </span>
          <div class="brand-text">
            <h1>产线布局比选 · 分层叠加视图</h1>
            <p>SolidJS + PixiJS v8 + pixi-viewport · 多机可达域 / 设备轮廓 / 干涉分析</p>
          </div>
        </div>

        <div class="mode-seg" role="tablist" aria-label="视图模式" data-testid="mode-switch">
          <button
            type="button"
            role="tab"
            class={appState.mode === 'compare' ? 'seg-btn seg-active' : 'seg-btn'}
            data-testid="mode-compare"
            onClick={() => setMode('compare')}
          >
            <span class="seg-ico">⧉</span> 两套方案并排比选
          </button>
          <button
            type="button"
            role="tab"
            class={appState.mode === 'single' ? 'seg-btn seg-active' : 'seg-btn'}
            data-testid="mode-single"
            onClick={() => setMode('single')}
          >
            <span class="seg-ico">▤</span> 单方案切换检视
          </button>
        </div>

        <div class="header-actions">
          <button
            type="button"
            class={appState.syncCamera && appState.mode === 'compare' ? 'hdr-btn hdr-btn-on' : 'hdr-btn'}
            data-testid="sync-toggle"
            onClick={toggleSyncCamera}
            disabled={appState.mode !== 'compare'}
            title="并排模式下两面板平移缩放联动"
          >
            <span class="sync-ico">🔗</span> 视角联动 {appState.syncCamera ? '开' : '关'}
          </button>
          <button type="button" class="hdr-btn" data-testid="show-all-layers" onClick={showAllLayers}>
            全部图层显示
          </button>
          <button type="button" class="hdr-btn hdr-btn-primary" data-testid="fit-all" onClick={fitAll}>
            复位整线视图
          </button>
        </div>
      </header>

      <div class="app-body">
        <main class="view-main">
          <Switch>
            <Match when={appState.mode === 'compare'}>
              <div class="compare-grid" data-testid="compare-grid">
                <ScenePanel panelId="left" schemeId={() => 'A'} />
                <ScenePanel panelId="right" schemeId={() => 'B'} />
              </div>
            </Match>
            <Match when={appState.mode === 'single'}>
              <div class="single-wrap" data-testid="single-wrap">
                <div class="scheme-tabs" data-testid="scheme-tabs">
                  <button
                    type="button"
                    class={appState.activeScheme === 'A' ? 'scheme-tab tab-active tab-a' : 'scheme-tab'}
                    data-testid="tab-A"
                    onClick={() => setActiveScheme('A')}
                  >
                    <span class="tab-letter">A</span>
                    {SCHEMES.A.title.replace(/^方案 A · /, '')}
                  </button>
                  <button
                    type="button"
                    class={appState.activeScheme === 'B' ? 'scheme-tab tab-active tab-b' : 'scheme-tab'}
                    data-testid="tab-B"
                    onClick={() => setActiveScheme('B')}
                  >
                    <span class="tab-letter">B</span>
                    {SCHEMES.B.title.replace(/^方案 B · /, '')}
                    {SCHEMES.B.recommended && <span class="reco-badge">推荐</span>}
                  </button>
                  <span class="tab-verdict" data-testid="tab-verdict">
                    {SCHEMES[appState.activeScheme].verdict}
                  </span>
                </div>
                <ScenePanel panelId="main" schemeId={() => appState.activeScheme} />
              </div>
            </Match>
          </Switch>
        </main>

        <LayerPanel />
      </div>

      <footer class="app-statusbar" data-testid="statusbar">
        <span class="status-hint" data-testid="status-hint">
          <span class="status-dot" />
          {appState.hint}
        </span>
        <span class="status-stats">
          <span class="stat-chip stat-a">
            方案 A：干涉 {sumA().total} · 结构 {sumA().structureCount}
          </span>
          <span class="stat-chip stat-b">
            方案 B：干涉 {sumB().total} · 结构 {sumB().structureCount}
          </span>
          <span class="status-tech">矢量渲染 · 任意缩放不糊</span>
        </span>
      </footer>
    </div>
  )
}
