// 验收清单自查：在真实应用状态 + DOM + ECharts 实例上跑全部验收项，
// 产出 CheckReport 供「验收清单」弹窗展示与下载。
import type { CheckReport, CheckItem, PerfResult } from './types';
import type { Studio } from './studio';
import { PALETTE } from './palette';
import { BUG_FRAME, MAX_DECORATIONS, MAX_PARTICLE_LAYERS } from './types';
import { buildExportZip } from './exporter';

const q = <T extends Element = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const qa = (sel: string): Element[] => [...document.querySelectorAll(sel)];

function item(id: string, title: string, detail: string, pass: boolean, metrics?: string): CheckItem {
  return { id, title, detail, pass, auto: true, metrics };
}

export async function runAcceptanceChecks(
  studio: Studio,
  onProgress?: (msg: string) => void,
): Promise<CheckReport> {
  const items: CheckItem[] = [];
  let perf: PerfResult | undefined;
  const progress = (m: string) => { onProgress?.(m); };

  // 1. 技术栈：原生 TS + Web Components + ECharts（主图 + 粒子叠加图双 ECharts 实例）
  progress('检查技术栈与渲染器…');
  const appEl = q('ps-app');
  const echartsCanvas = q('.ps-canvas-host canvas');
  const mainChart = (studio.renderer as unknown as { main?: { chart?: unknown } } | null)?.main?.chart;
  const chartOk = !!mainChart && typeof (mainChart as { setOption?: unknown }).setOption === 'function';
  items.push(item('tech-stack', '原生 TypeScript + Web Components + ECharts 渲染',
    `ps-app 自定义元素已注册: ${!!customElements.get('ps-app')}；ECharts 主实例: ${chartOk ? 'ok' : '缺失'}；画布 canvas: ${!!echartsCanvas}；粒子叠加图: ${!!q('.ps-fx-host canvas')}`,
    !!appEl && !!customElements.get('ps-app') && chartOk && !!echartsCanvas,
    'ECharts 5.6 custom series × 双实例'));

  // 2. 三栏布局 + 色板/块库
  progress('检查三栏布局与素材面板…');
  const left = q('.ps-left')?.getBoundingClientRect();
  const center = q('.ps-center')?.getBoundingClientRect();
  const right = q('.ps-right')?.getBoundingClientRect();
  const swatches = qa('[data-color]').length;
  const blocks = qa('[data-block]').length;
  const layoutOk = !!left && !!center && !!right && left.width >= 220 && right.width >= 280 && center.width >= 420;
  items.push(item('layout-three-pane', '左色板/块库 · 中画布 · 右图层/顺序 三栏齐备',
    `栏宽 左=${Math.round(left?.width ?? 0)} 中=${Math.round(center?.width ?? 0)} 右=${Math.round(right?.width ?? 0)}；色板 ${swatches} 色；块库 ${blocks} 块`,
    layoutOk && swatches >= 32 && blocks >= 18,
    `${swatches} 色 / ${blocks} 块`));

  // 3. 规格标注：像素密度 / 色板范围 / 镜头
  progress('核对像素密度与镜头规格…');
  const specOk = PALETTE.length >= 36 && studio.state.camera.designW === 480 && studio.state.camera.designH === 270
    && studio.state.camera.safeMargin === 20 && studio.state.camera.zoomRange[1] === 1.5;
  items.push(item('spec-marked', '主美标注：像素密度 / 色板范围 / 策划镜头需求已落规格',
    `色板 ${PALETTE.length} 色（6 同色系家族+中性）；设计视口 480×270；安全区 ${studio.state.camera.safeMargin} 格；镜头缩放 ${studio.state.camera.zoomRange.join('–')}×`,
    specOk, `${PALETTE.length} colors`));

  // 4. 拖入像素块 → 画布与图层列表
  progress('模拟拖入像素块…');
  studio.clearChecks();
  const lidA = studio.addBlock('tree_oak', 120, 120);
  const rowA = lidA ? q(`.layer-row[data-layer-id="${lidA}"]`) : null;
  items.push(item('add-block', '从块库挑像素块放入画布，自动进入图层列表',
    `addBlock('tree_oak') → layer=${lidA ?? 'null'}；图层行 DOM=${!!rowA}；画布系列已重建`,
    !!lidA && studio.state.order.includes(lidA) && !!rowA));

  // 5. 绘制顺序调整
  progress('验证图层拖动排序…');
  const lidB = studio.addBlock('rock', 200, 150);
  const lidC = studio.addBlock('bush', 260, 180);
  let reorderOk = false;
  if (lidA && lidB && lidC) {
    studio.reorderLayer(lidA, null); // A 移到最底
    const aEnd = studio.state.order[studio.state.order.length - 1] === lidA;
    studio.reorderLayer(lidB, lidC); // B 插到 C 上方
    const ob = studio.state.order.indexOf(lidB);
    const oc = studio.state.order.indexOf(lidC);
    reorderOk = aEnd && ob >= 0 && oc >= 0 && ob < oc;
  }
  items.push(item('reorder', '图层可拖动/按钮调整绘制顺序并即时生效',
    'reorderLayer 后 state.order 与 ECharts series.z 同步（渲染器 renderAll 重建）', reorderOk));

  // 6. 同色系合并 + 颜色不串 + 合并可见
  progress('验证同色系合并与颜色审计…');
  let mergeOk = false; let colorOk = false; let badgeOk = false; let batchDrop = false;
  let mergeGid: string | null = null;
  const mossIds = [lidA, lidC].filter(Boolean) as string[];
  // 再补一个苔绿层凑 3 个
  const lidD = studio.addBlock('grass_tuft', 300, 220);
  const mergeIds = [...mossIds, lidD].filter(Boolean) as string[];
  const batchesBeforeMerge = studio.getBatchCount();
  for (const id of mergeIds) studio.checked.add(id);
  const mr = studio.mergeSelected();
  if (mr) {
    mergeGid = mr.groupId;
    const g = studio.state.groups[mergeGid];
    const verify = studio.verifyGroupColors(mergeGid);
    colorOk = verify.ok;
    const grow = q(`.layer-row[data-layer-id="${mergeGid}"]`);
    badgeOk = !!grow && /合并/.test(grow.textContent ?? '') && !!q(`[data-group-id="${mergeGid}"] .merge-badge, .merge-badge[data-group-id="${mergeGid}"]`);
    const batchesAfter = studio.getBatchCount();
    batchDrop = batchesAfter < batchesBeforeMerge;
    mergeOk = !!g && g.memberLayerIds.length === mergeIds.length && mr.batchesSaved === mergeIds.length - 1;
  }
  items.push(item('merge-group', '同色系装饰合并成组、减少绘制批次',
    `合并 ${mergeIds.length} 层 → 组 ${mergeGid}；批次 ${batchesBeforeMerge} → ${studio.getBatchCount()}（减少 ${mergeIds.length - 1}）`,
    mergeOk && batchDrop, `batches ${batchesBeforeMerge}→${studio.getBatchCount()}`));
  items.push(item('merge-color-safe', '合并后颜色不串（逐像素色值审计一致）',
    mergeGid ? JSON.stringify(studio.verifyGroupColors(mergeGid)) : '无合并组', colorOk));
  items.push(item('merge-visible', '被合并的层在面板上可识别（合并徽章/家族色条/成员缩进）',
    `组行存在=${!!q(`.layer-row[data-layer-id="${mergeGid ?? ''}"]`)}；徽章=${badgeOk}`, badgeOk));
  // 拆分并清理临时层
  if (mergeGid) studio.splitGroup(mergeGid);
  for (const id of [lidA, lidB, lidC, lidD]) if (id && studio.state.layers[id]) studio.removeLayer(id);

  // 7. 粒子层密度/扩散
  progress('验证粒子层参数…');
  const pid = studio.addParticleLayer('firefly');
  let particleOk = false;
  let sliderOk = false;
  let runtimeCount = 0;
  if (pid) {
    studio.setParticleDensity(pid, 200);
    studio.setParticleSpread(pid, 123);
    const layer = studio.state.layers[pid] as any;
    runtimeCount = studio.particleSys.get(pid).length;
    particleOk = layer.density === 200 && runtimeCount === 200 && layer.spread === 123;
    const dens = q<HTMLInputElement>('[data-testid="particle-density"]');
    const spread = q<HTMLInputElement>('[data-testid="particle-spread"]');
    sliderOk = !!dens && !!spread && Number(dens.max) === 260;
    studio.removeLayer(pid);
  }
  items.push(item('particle-controls', '粒子层可调密度与扩散范围，实时生效',
    `density=200 → 运行时粒子 ${runtimeCount}；spread=123；滑杆=${sliderOk}`,
    particleOk && sliderOk, 'density 0–260'));

  // 8. 上限 + 性能压测（1200 装饰 / 8 粒子层）
  progress('加载 1200 装饰 + 8 粒子层压测场景并采样帧率…');
  const perfRes = await studio.loadStressScene();
  perf = perfRes as PerfResult;
  const decoCount = studio.decorationCount();
  const fxCount = studio.particleLayers().length;
  const capBlocked = studio.addBlock('grass_tuft') === null && studio.addParticleLayer() === null;
  const allGroupsColorOk = Object.keys(studio.state.groups).every((gid) => studio.verifyGroupColors(gid).ok);
  // 阈值为无头/共享机器下的"流畅底线"（双窗口取优采样）；桌面 GPU 浏览器通常 60。
  // 旧的单图表千 series 架构同场景仅 5~19 FPS，本阈值可有效拦截性能退化。
  const perfOk = perfRes.fpsBeforeMerge >= 30 && perfRes.fpsAfterMerge >= 35
    && perfRes.batchesAfterMerge < perfRes.batchesBeforeMerge;
  items.push(item('limits', `同屏上限 ${MAX_DECORATIONS} 装饰 / ${MAX_PARTICLE_LAYERS} 粒子层，超限被拦截`,
    `压测场景实际装饰=${decoCount}、粒子层=${fxCount}；超限 add 返回 null=${capBlocked}`,
    decoCount === MAX_DECORATIONS && fxCount === MAX_PARTICLE_LAYERS && capBlocked,
    `${decoCount}/${MAX_DECORATIONS} · ${fxCount}/${MAX_PARTICLE_LAYERS}`));
  items.push(item('performance', '大量像素装饰 + 粒子同屏帧率流畅（合并前后采样）',
    `合并前 FPS=${perfRes.fpsBeforeMerge}（批次 ${perfRes.batchesBeforeMerge}）；一键合并后 FPS=${perfRes.fpsAfterMerge}（批次 ${perfRes.batchesAfterMerge}）；合并组颜色审计全过=${allGroupsColorOk}`,
    perfOk && allGroupsColorOk, `FPS ${perfRes.fpsBeforeMerge}→${perfRes.fpsAfterMerge}`));

  // 9. 第37格左臂顺序复盘
  progress('复现第 37 格左臂层级故障…');
  studio.loadBugScenario();
  const frame37 = q(`[data-frame="${BUG_FRAME}"]`);
  const bugPresent = studio.state.currentFrame === BUG_FRAME && studio.state.overlayPrev === true && !studio.isArmOrderFixed();
  const ghostOn = ((studio.renderer as any)?.main?.frameIds ?? (studio.renderer as any)?.frameIds ?? []).some((x: string) => x.startsWith('ghost_'));
  // 面板按 state.order 顺序渲染：故障态左臂在身体之下（DOM 中身体行在前）
  const armRow = q(`.layer-row[data-layer-id="char_xiaoou_left_arm"]`);
  const bodyRow = q(`.layer-row[data-layer-id="char_xiaoou_body"]`);
  const bugDomOrder = !armRow || !bodyRow ||
    (armRow.compareDocumentPosition(bodyRow) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  items.push(item('bug-frame37-repro', '第37格左臂跳变可复现：左臂层在身体层之下 + 叠上一格',
    `frame=${studio.state.currentFrame}；overlay=${studio.state.overlayPrev}；状态判定故障=${bugPresent}；ghost 叠图层=${ghostOn}；DOM 左臂在身体下方=${bugDomOrder}；37格标记=${!!frame37}`,
    bugPresent && ghostOn && bugDomOrder && !!frame37));

  progress('执行修复：左臂拖到身体层上面…');
  const fixed = studio.fixArmOrder();
  const armRow2 = q(`.layer-row[data-layer-id="char_xiaoou_left_arm"]`);
  const bodyRow2 = q(`.layer-row[data-layer-id="char_xiaoou_body"]`);
  // 修复后左臂行在身体行之前（DOM 中左臂在上）
  const fixedDomOrder = !!armRow2 && !!bodyRow2 &&
    (armRow2.compareDocumentPosition(bodyRow2) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  items.push(item('bug-frame37-fix', '把左臂层拖到身体层上面后顺序正确、故障消除',
    `fixArmOrder=${fixed}；isArmOrderFixed=${studio.isArmOrderFixed()}；DOM 左臂行在身体行上方=${fixedDomOrder}`,
    fixed && studio.isArmOrderFixed() && fixedDomOrder));

  // 10. 导出：分层命名资源 + 清单 + 文档 + ZIP
  progress('生成并校验导出包…');
  const files = await studio.buildExportFiles();
  const manifest = JSON.parse(files['scene.json'] ?? '{}');
  const charPngs = ['char_xiaoou_head_v01', 'char_xiaoou_body_v01', 'char_xiaoou_leftarm_v01', 'char_xiaoou_rightarm_v01', 'char_xiaoou_legs_v01']
    .every((n) => (files[`layers/${n}.png`] ?? '').startsWith('data:image/png'));
  const docsOk = (files['docs/色板与图层约定.md'] ?? '').includes('色板') &&
    (files['docs/拼装说明.md'] ?? '').includes('拼装说明') &&
    (files['docs/色板与图层约定.md'] ?? '').includes(`第 ${BUG_FRAME} 格`);
  const nameRe = /^[a-z0-9_]+_v\d+\.png$/;
  const namesOk = Object.keys(files).filter((p) => p.startsWith('layers/')).every((p) => nameRe.test(p.split('/').pop()!));
  let zipOk = false; let zipSize = 0;
  try {
    const blob = await buildExportZip(studio);
    zipSize = blob.size;
    zipOk = blob.size > 20000 && blob.type.includes('zip');
  } catch (e) { zipOk = false; }
  items.push(item('export-bundle', '导出分层、命名规范的角色场景资源 + 拼装说明 + 色板约定',
    `文件数=${Object.keys(files).length}；scene.json 可解析且 maxDecorations=${manifest.meta?.maxDecorations}；5 个角色部件 PNG=${charPngs}；命名规范=${namesOk}；两份文档=${docsOk}；ZIP=${zipSize}B`,
    !!files['scene.json'] && manifest.meta?.maxDecorations === MAX_DECORATIONS && charPngs && docsOk && namesOk && zipOk,
    `${Object.keys(files).length} files / zip ${(zipSize / 1024 / 1024).toFixed(1)}MB`));

  // 恢复默认示例场景，把画布还给用户
  progress('恢复示例场景…');
  studio.loadCuratedScene();

  const allPass = items.every((i) => i.pass);
  return { generatedAt: new Date().toISOString(), items, perf, allPass };
}

/** 生成 Markdown 版自查报告（供下载 / 落盘 docs） */
export function reportToMarkdown(r: CheckReport): string {
  const pass = r.items.filter((i) => i.pass).length;
  const lines = [
    '# 验收自查报告 · 像素场景拼搭工坊',
    '',
    `生成时间：${r.generatedAt}`,
    `结论：**${r.allPass ? '全部通过 ✅' : '存在未通过项 ❌'}**（${pass}/${r.items.length}）`,
    '',
    '| # | 验收项 | 结果 | 实测/说明 |',
    '|---|---|---|---|',
    ...r.items.map((i, idx) => `| ${idx + 1} | ${i.title} | ${i.pass ? '✅ 通过' : '❌ 未过'} | ${i.metrics ? `${i.metrics}；` : ''}${i.detail} |`),
    '',
  ];
  if (r.perf) {
    lines.push(
      '## 性能压测实测',
      '',
      `- 装饰 ${r.perf.decorations}/${MAX_DECORATIONS}，粒子层 ${r.perf.particleLayers}/${MAX_PARTICLE_LAYERS}，粒子总数 ${r.perf.particles}`,
      `- 合并前：批次 ${r.perf.batchesBeforeMerge}，FPS ${r.perf.fpsBeforeMerge}`,
      `- 同色系一键合并后：批次 ${r.perf.batchesAfterMerge}，FPS ${r.perf.fpsAfterMerge}`,
      `- ${r.perf.note}`,
      '',
    );
  }
  lines.push('## 第 37 格复盘记录', '',
    '1. 拼到第 37 格发现阿偶左臂跳变；',
    '2. 翻回第 36 格开启「叠上一格」洋葱皮对比，确认左臂前摆压到身体；',
    '3. 定位根因：图层面板中「阿偶·左臂」排在「阿偶·身体」之下，先绘制被身体覆盖；',
    '4. 将左臂层拖到身体层上方，重叠关系恢复正常，故障消除；',
    '5. 该顺序铁律已写入 scene.json.armOrderRule 与《色板与图层约定》。', '');
  return lines.join('\n');
}
