// 右栏·摊位属性:框架/背板选择、尺寸编辑(历史合并)、进深冲突求解(场景 10)。
import { For, Match, Show, Switch, createEffect, createMemo, createSignal } from 'solid-js';
import { actions, reflowResult } from '@/state/actions';
import { appStore } from '@/state/store';
import { useSelectedStall } from '@/state/selectors';
import { getModule, resolvePorts } from '@/domain/catalog';
import { CATEGORY_LABEL } from '@/domain/constants';
import type { SolveResult, StallDims } from '@/domain/types';
import { backboardOptions, frameOptions, portLabel } from './options';
import { fmtM } from './format';

const ROW_NAME: Record<string, string> = {
  'row:NORTH': '北排(临街)',
  'row:SOUTH': '南排(内侧)',
};

export default function StallPropertiesPanel() {
  const stall = createMemo(useSelectedStall());
  const [lastSolve, setLastSolve] = createSignal<SolveResult | null>(null);

  // 换选中摊位时清掉上一个摊位的求解摘要。
  createEffect(() => {
    void stall()?.id;
    setLastSolve(null);
  });

  const catalog = createMemo(() => appStore.project.catalog);
  const frames = createMemo(() => frameOptions(catalog()));
  const boards = createMemo(() => backboardOptions(catalog()));
  const ports = createMemo(() => {
    const s = stall();
    return s ? resolvePorts(s, catalog()) : null;
  });

  /** 本摊卷入的进深类 ERROR(决定求解按钮可用性)。 */
  const depthErrors = createMemo(() => {
    const s = stall();
    if (!s) return [];
    return reflowResult().conflicts.filter(
      (c) =>
        c.severity === 'ERROR' &&
        (c.kind === 'FOOTPRINT_OVERLAP' || c.kind === 'INSUFFICIENT_GAP') &&
        c.stallIds.includes(s.id),
    );
  });

  const stallNo = (id: string): string => appStore.project.stalls[id]?.stallNo ?? id;

  const onDimInput = (key: keyof StallDims) => (e: Event) => {
    const s = stall();
    if (!s) return;
    const value = Number((e.target as HTMLInputElement).value);
    if (Number.isNaN(value) || value <= 0) return;
    actions.updateStallDims(s.id, { [key]: value }, true);
  };

  const onDimCommit = () => actions.endStallDimsEdit();

  const runSolve = () => {
    const s = stall();
    if (!s) return;
    setLastSolve(actions.resolveByDepthShrink(s.id));
  };

  return (
    <Show when={stall()} fallback={<div class="empty-text">在左侧列表或 3D 视口中选择一个摊位</div>}>
      {(s) => (
        <div class="props">
          <h3>
            {s().stallNo}
            <span class="dim" style={{ 'margin-left': '8px', 'font-weight': '400' }}>
              {CATEGORY_LABEL[s().category]} · {ROW_NAME[s().rowId]}
            </span>
          </h3>

          {/* 框架 */}
          <div class="section">
            <h4>模块框架</h4>
            <div class="field">
              <label>框架 SKU(单开间 / 双开间 / 熟食操作台)</label>
              <select value={s().frameSku} onChange={(e) => actions.setFrame(s().id, e.currentTarget.value)}>
                <For each={frames()}>
                  {(f) => (
                    <option value={f.sku}>
                      {f.name}({f.bays} 开间 · {portLabel(f.port)}
                      {f.frontOverhang > 0 ? ` · 挑出 ${f.frontOverhang}m` : ''})
                    </option>
                  )}
                </For>
              </select>
            </div>
            <Show when={ports()}>
              {(p) => (
                <div class="info-line">
                  <span class="k">连接件端口</span>
                  <span class="port-flow" style={{ margin: 0 }}>
                    左 <span class="port-chip">{p().left}</span>
                    右 <span class="port-chip">{p().right}</span>
                  </span>
                </div>
              )}
            </Show>
            <div class="row-meta">
              白名单接缝:无端口平接(NONE/NONE)或右扩展口对左扩展口(RIGHT/LEFT),其余判错位。
            </div>
          </div>

          {/* 背板 */}
          <div class="section">
            <h4>背板</h4>
            <div class="field">
              <select
                value={s().backboardSku ?? ''}
                onChange={(e) =>
                  actions.setBackboard(s().id, e.currentTarget.value === '' ? undefined : e.currentTarget.value)
                }
              >
                <option value="">无背板</option>
                <For each={boards()}>
                  {(b) => (
                    <option value={b.sku}>
                      {b.name}(高 {b.height}m)
                    </option>
                  )}
                </For>
              </select>
            </div>
          </div>

          {/* 尺寸 */}
          <div class="section">
            <h4>模块尺寸(米)——改动后整排顺连接件重推</h4>
            <div class="dim-grid">
              <div class="field">
                <label>宽(标准 {getModule(catalog(), s().frameSku).bays * catalog().bayWidth}m)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={s().dims.width}
                  onInput={onDimInput('width')}
                  onChange={onDimCommit}
                />
              </div>
              <div class="field">
                <label>进深</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={s().dims.depth}
                  onInput={onDimInput('depth')}
                  onChange={onDimCommit}
                />
              </div>
              <div class="field">
                <label>高(背板跟随)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={s().dims.height}
                  onInput={onDimInput('height')}
                  onChange={onDimCommit}
                />
              </div>
            </div>
            <div class="row-meta">
              目录可选进深 [{catalog().depthOptions.join('、')}]m,可选高度 [{catalog().heightOptions.join('、')}
              ]m;陈列台按进深比例自动重算并钳制在 0.3–0.8m。
            </div>
          </div>

          {/* 进深冲突求解(场景 10) */}
          <div class="section">
            <h4>接缝进深求解</h4>
            <div class="solve-box">
              <Switch>
                {/* 三态互斥:已有求解结果 / 存在进深冲突待求解 / 无冲突 */}
                <Match when={lastSolve()}>
                  {(r) => (
                    <div style={{ margin: 0 }}>
                      <strong class={r().resolved ? 'ok' : 'bad'}>
                        {r().resolved ? '已解决' : '未能完全解决'} · 迭代 {r().iterations} 轮
                      </strong>
                      <Show when={r().adjustments.length > 0}>
                        <ul>
                          <For each={r().adjustments}>
                            {(a) => (
                              <li>
                                {stallNo(a.stallId)} 进深 {a.fromDepth.toFixed(2)} → {a.toDepth.toFixed(2)}m
                              </li>
                            )}
                          </For>
                        </ul>
                      </Show>
                      <Show when={!r().resolved}>
                        <div class="row-meta">
                          邻居已收缩到最小进深 {fmtM(appStore.project.settings.minDepth)} 仍不满足,保留{' '}
                          {r().remaining.length} 条冲突,请手动减少模块或调整名单。
                        </div>
                      </Show>
                      <Show when={depthErrors().length > 0}>
                        <button
                          class="primary"
                          style={{ 'margin-top': '8px', width: '100%' }}
                          onClick={runSolve}
                        >
                          再次收隔壁进深再顺排
                        </button>
                      </Show>
                    </div>
                  )}
                </Match>
                <Match when={depthErrors().length > 0}>
                  <div>检测到 {depthErrors().length} 条接缝进深冲突(后排构件顶碰/间距不足)。</div>
                  <button
                    class="primary"
                    style={{ 'margin-top': '8px', width: '100%' }}
                    onClick={runSolve}
                  >
                    收隔壁进深再顺排
                  </button>
                </Match>
                <Match when={true}>
                  <div class="row-meta" style={{ margin: 0 }}>
                    本摊无进深类冲突,无需收缩邻居。
                  </div>
                </Match>
              </Switch>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}
