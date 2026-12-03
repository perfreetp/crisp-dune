import { createMemo, For } from 'solid-js'
import type { SchemeId } from '../types'
import { SCHEMES } from '../data/layouts'
import { appState, toggleLayer, setHeight, focusRobot, setInterferenceFilter, resetHeights, setLayerVisible, currentInterferences } from '../state'
import { reachEnvelope, areaM2 } from '../lib/geometry'
import { summarize } from '../lib/analysis'

function SchemeGroup(props: { sid: SchemeId }) {
  const sid = props.sid
  const scheme = SCHEMES[sid]
  const records = createMemo(() => currentInterferences(sid))
  const stats = createMemo(() => summarize(records()))
  const vis = (key: string) => appState.schemes[sid].visible[key] !== false
  const focusId = () => appState.schemes[sid].focusRobotId
  const filter = () => appState.schemes[sid].interferenceFilter

  const chipClick = (robotId: string) => {
    setLayerVisible(sid, 'interference', true)
    focusRobot(sid, robotId)
  }

  return (
    <section class="layer-group" data-testid={`layer-group-${sid}`}>
      <div class="layer-group-head">
        <span class="scheme-tag" data-testid={`scheme-tag-${sid}`}>{sid}</span>
        <div class="layer-group-title">
          <b>{scheme.title.replace(/^方案 [AB] · /, '')}</b>
          <small data-testid={`stats-${sid}`}>
            干涉 {stats().total} 处 · 结构风险 {stats().structureCount} · {stats().totalAreaM2.toFixed(2)} m²
          </small>
        </div>
        <button type="button" class="link-btn" data-testid={`reset-heights-${sid}`} onClick={() => resetHeights(sid)} title="恢复默认底座高度">
          重置高度
        </button>
      </div>

      <div class="layer-rows">
        <label class="layer-row checkline" data-testid={`row-grid-${sid}`}>
          <input
            type="checkbox"
            class="layer-check"
            checked={vis('grid')}
            onChange={() => toggleLayer(sid, 'grid')}
            data-testid={`toggle-grid-${sid}`}
          />
          <span class="layer-swatch sw-grid" />
          <span class="layer-label">基准网格 / 安装基准</span>
        </label>

        <label class="layer-row checkline" data-testid={`row-equipment-${sid}`}>
          <input
            type="checkbox"
            class="layer-check"
            checked={vis('equipment')}
            onChange={() => toggleLayer(sid, 'equipment')}
            data-testid={`toggle-equipment-${sid}`}
          />
          <span class="layer-swatch sw-equip" />
          <span class="layer-label">周边设备与工装轮廓</span>
          <em class="row-count">{scheme.equipment.length}</em>
        </label>

        <div class="layer-row checkline interference-row" data-testid={`row-interference-${sid}`}>
          <label class="checkline-inner">
            <input
              type="checkbox"
              class="layer-check"
              checked={vis('interference')}
              onChange={() => toggleLayer(sid, 'interference')}
              data-testid={`toggle-interference-${sid}`}
            />
            <span class="layer-swatch sw-interf" />
            <span class="layer-label">干涉区底色（重叠）</span>
          </label>
          <div class="filter-seg" data-testid={`interf-filter-${sid}`}>
            <button
              type="button"
              class={filter() === 'all' ? 'seg-active' : ''}
              onClick={() => setInterferenceFilter(sid, 'all')}
              data-testid={`filter-all-${sid}`}
            >
              全部
            </button>
            <button
              type="button"
              class={filter() === 'structure' ? 'seg-active' : ''}
              onClick={() => setInterferenceFilter(sid, 'structure')}
              data-testid={`filter-structure-${sid}`}
            >
              仅结构
            </button>
          </div>
        </div>

        <div class="robot-layer-list">
          <For each={scheme.robots}>
            {(r) => {
              const h = () => appState.schemes[sid].heights[r.id] ?? r.baseHeight
              const env = () => reachEnvelope(r, h())
              const isFocus = () => focusId() === r.id
              return (
                <div
                  classList={{ 'robot-layer-row': true, 'is-focused': isFocus() }}
                  data-testid={`robot-row-${sid}-${r.id}`}
                >
                  <div class="robot-row-top">
                    <label class="checkline robot-check">
                      <input
                        type="checkbox"
                        class="layer-check"
                        checked={vis(`env:${r.id}`)}
                        onChange={() => toggleLayer(sid, `env:${r.id}`)}
                        data-testid={`env-toggle-${sid}-${r.id}`}
                        aria-label={`${r.name} 可达域层显隐`}
                      />
                      <span class="robot-dot" style={{ background: r.colorCss, 'box-shadow': `0 0 7px ${r.colorCss}aa` }} />
                    </label>
                    <button
                      type="button"
                      class="robot-main"
                      onClick={() => focusRobot(sid, r.id)}
                      data-testid={`focus-btn-${sid}-${r.id}`}
                      title="点击：只看该机械臂可达域，其余层压暗"
                    >
                      <b>{r.name}</b>
                      <small>
                        {r.model} · {r.vendor}
                      </small>
                    </button>
                    <button
                      type="button"
                      class="focus-mini"
                      classList={{ 'focus-mini-on': isFocus() }}
                      onClick={() => focusRobot(sid, r.id)}
                      data-testid={`focus-mini-${sid}-${r.id}`}
                      title="聚焦该机械臂"
                      aria-label={`聚焦${r.name}`}
                    >
                      ◎
                    </button>
                  </div>
                  <div class="height-ctl">
                    <span class="h-label">底座高度</span>
                    <input
                      type="range"
                      class="height-slider"
                      min={r.heightMin}
                      max={r.heightMax}
                      step={r.heightStep}
                      value={h()}
                      style={{ 'accent-color': r.colorCss }}
                      onInput={(e) => setHeight(sid, r.id, Number(e.currentTarget.value))}
                      data-testid={`height-slider-${sid}-${r.id}`}
                      aria-label={`${r.name} 底座高度`}
                    />
                    <input
                      type="number"
                      class="height-num"
                      min={r.heightMin}
                      max={r.heightMax}
                      step={r.heightStep}
                      value={h()}
                      onChange={(e) => setHeight(sid, r.id, Number(e.currentTarget.value))}
                      data-testid={`height-input-${sid}-${r.id}`}
                      aria-label={`${r.name} 底座高度数值`}
                    />
                    <span class="h-unit">mm</span>
                    <span class="r-readout" data-testid={`reach-${sid}-${r.id}`} style={{ color: r.colorCss }}>
                      R{Math.round(env().outer)}
                    </span>
                  </div>
                </div>
              )
            }}
          </For>
        </div>
      </div>

      <div class="interf-list" data-testid={`interf-list-${sid}`}>
        <div class="interf-list-head">
          干涉清单
          <span class="interf-list-count">{stats().total}</span>
        </div>
        <div class="interf-items">
          <For each={records()}>
            {(rec) => (
              <button
                type="button"
                classList={{ 'interf-chip': true, 'is-structure': rec.category === 'structure' }}
                onClick={() => chipClick(rec.robotId)}
                data-testid={`interf-chip-${sid}-${rec.robotId}-${rec.equipmentId}`}
                title={`${rec.robotName} 可达域与 ${rec.equipmentName} 重叠 ${areaM2(rec.areaMm2)}`}
              >
                <i class="interf-chip-mark" />
                <span class="interf-chip-txt">
                  <b>{rec.robotId}</b> ↔ {rec.equipmentName}
                </span>
                <em>{areaM2(rec.areaMm2)} · {rec.category === 'structure' ? '结构风险' : '工艺覆盖'}</em>
              </button>
            )}
          </For>
          {records().length === 0 && <div class="interf-empty">当前高度/过滤条件下无重叠区</div>}
        </div>
      </div>
    </section>
  )
}

export default function LayerPanel() {
  const shown = createMemo<SchemeId[]>(() =>
    appState.mode === 'compare' ? ['A', 'B'] : [appState.activeScheme],
  )
  const summaryA = createMemo(() => summarize(currentInterferences('A')))
  const summaryB = createMemo(() => summarize(currentInterferences('B')))

  return (
    <aside class="layer-panel" data-testid="layer-panel">
      <div class="panel-title">
        <span class="panel-title-ico">◧</span>
        图层控制
        <small>每层独立显隐 · 高度联动重画</small>
      </div>

      <div class="compare-summary" data-testid="compare-summary">
        <div class="summary-card summary-a">
          <div class="summary-card-head">
            <span class="scheme-tag tag-a">A</span>
            <b>直线贯通</b>
          </div>
          <p>干涉 <strong>{summaryA().total}</strong> 处 / 结构 <strong class="warn">{summaryA().structureCount}</strong></p>
          <p class="summary-area">重叠 {summaryA().totalAreaM2.toFixed(2)} m²</p>
        </div>
        <div class="summary-vs">VS</div>
        <div class="summary-card summary-b">
          <div class="summary-card-head">
            <span class="scheme-tag tag-b">B</span>
            <b>双列错列</b>
            {SCHEMES.B.recommended && <span class="reco-badge">推荐</span>}
          </div>
          <p>干涉 <strong>{summaryB().total}</strong> 处 / 结构 <strong class="warn">{summaryB().structureCount}</strong></p>
          <p class="summary-area">重叠 {summaryB().totalAreaM2.toFixed(2)} m²</p>
        </div>
      </div>

      <For each={shown()}>{(sid) => <SchemeGroup sid={sid} />}</For>

      <div class="legend-card" data-testid="legend">
        <div class="legend-title">图例</div>
        <div class="legend-item"><span class="legend-ring" style={{ 'border-color': '#22d3ee' }} />机械臂可达域环带（颜色对应机型）</div>
        <div class="legend-item"><span class="legend-line" />设备 / 工装轮廓层</div>
        <div class="legend-item"><span class="legend-interf" />干涉重叠区（红底斜线）</div>
        <div class="legend-item"><span class="legend-warn">▲</span>结构件碰撞风险（围栏 / 控制柜）</div>
        <div class="legend-item"><span class="legend-datum">◎</span>安装基准（两方案同一坐标框架）</div>
      </div>
    </aside>
  )
}
