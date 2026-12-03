// 厚度统计面板：每层覆盖率 / 平均厚度 / 峰值（需求 8、9 的数据侧）
import { BaseComponent, PANEL_CSS } from './base';
import { store } from '../store';
import { formatPercent } from '../util/canvas';
import { renderEngine } from '../render/renderer';
import type { ThicknessStats } from '../types';

const LABEL: Record<string, string> = {
  green: '贴骨绿锈',
  earth: '浮土锈',
  cinnabar: '朱砂斑',
};

export class StatsPanel extends BaseComponent {
  protected render(): void {
    const st = store.side;
    let stats: ThicknessStats[] = [];
    if (st.image && st.geometry) {
      stats = renderEngine.getStats(st, store.activeSide, store.getCinnabarGuardMap(store.activeSide), store.revision);
    }

    this.html(
      `
      <div class="panel-section">
        <h3>⑥ 厚度与覆盖统计</h3>
        ${
          stats.length === 0
            ? '<p class="hint">导入图像并刷出遮罩后，这里显示每层相对厚度；顶部「厚度视图」可看灰度叠加。</p>'
            : `<table>
                <thead><tr><th>层</th><th>覆盖率</th><th>均厚</th><th>峰值</th></tr></thead>
                <tbody>
                  ${stats
                    .map(
                      (s) => `
                    <tr>
                      <td>${LABEL[s.layer]}</td>
                      <td>${formatPercent(s.coverage)}</td>
                      <td>
                        <div class="bar"><i style="width:${(s.meanThickness * 100).toFixed(1)}%"></i></div>
                        ${(s.meanThickness * 100).toFixed(1)}%
                      </td>
                      <td>${(s.maxThickness * 100).toFixed(1)}%</td>
                    </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>`
        }
        <p class="hint">厚度为相对值：遮罩覆盖 × 厚度滑块 × 颗粒起伏；灰度视图越亮代表三层叠加越厚，用于对照锈蚀分层示意。</p>
      </div>`,
      PANEL_CSS + `
      table { width:100%; border-collapse:collapse; font-size:11px; }
      th, td { padding:5px 4px; border-bottom:1px solid var(--border); text-align:left; }
      th { color:var(--fg-dim); font-weight:500; }
      .bar { display:inline-block; width:60px; height:6px; background:var(--panel-2); border-radius:3px; vertical-align:middle; margin-right:6px; }
      .bar i { display:block; height:100%; background:linear-gradient(90deg,var(--accent),var(--accent-2)); border-radius:3px; }
      `,
    );
  }
}
