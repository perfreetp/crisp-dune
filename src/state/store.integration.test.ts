// 状态层集成测试:UI 实际调用的 actions -> Solid store -> reflow memo 链路。
// 不依赖 DOM:localStorage 用内存桩替代;createStore/createMemo 在 solid-js/store 与 solid-js 中可独立于 DOM 运行。
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { createRoot } from 'solid-js';

// localStorage 桩必须在 store 模块(persistence 加载即读取)之前就位:
// 静态 import 会被提升到 vi.stubGlobal 之前执行,因此先打桩、再动态导入被测模块。
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
});
vi.stubGlobal('location', { reload: vi.fn() });

const { actions, reflowResult } = await import('./actions');
const { appStore, setStore } = await import('./store');
const { createHistory } = await import('./history');
const { buildProject } = await import('@/domain/factory');
const { sampleCatalog } = await import('@/data/sampleCatalog');
const { sampleVenue } = await import('@/data/sampleVenue');
const { sampleRoster } = await import('@/data/sampleRoster');
const { stallIdByNo } = await import('@/domain/testHelpers');

// 全部用例共享一个 root,消除 "computations created outside a createRoot" 告警。
createRoot(() => {
  beforeEach(() => {
    mem.clear();
    // store 是模块级单例:每个用例前重新播种样例项目并清空历史,保证基线确定。
    setStore({
      project: buildProject(sampleVenue, structuredClone(sampleCatalog), structuredClone(sampleRoster)),
      history: createHistory(),
      selection: { kind: 'none', id: null },
    });
  });

  describe('actions 与 reflow memo 集成', () => {
    it('setFrame 换双开间后宽度按 2 bay 重置,且 reflow memo 同步产出新 placement', () => {
      const id = stallIdByNo(appStore.project, 'N-01');
      expect(appStore.project.stalls[id].dims.width).toBe(1);

      actions.setFrame(id, 'FR-D-R');

      expect(appStore.project.stalls[id].frameSku).toBe('FR-D-R');
      expect(appStore.project.stalls[id].dims.width).toBe(2);
      const placement = reflowResult().derivedStalls[id].placement;
      expect(placement.x1 - placement.x0).toBe(2);
      // 同排其后摊位被顺推:排起点 startX=0.5,N-01 占 2m 后 N-02 的 x0 = 2.5
      const n2 = stallIdByNo(appStore.project, 'N-02');
      expect(reflowResult().derivedStalls[n2].placement.x0).toBe(2.5);
    });

    it('场景 4:两个相邻 FR-D-R 产生连接件错位,右摊改 FR-D-L 后消除并挂连接件 SKU', () => {
      const n2 = stallIdByNo(appStore.project, 'N-02');
      const n3 = stallIdByNo(appStore.project, 'N-03');
      actions.setFrame(n2, 'FR-D-R');
      actions.setFrame(n3, 'FR-D-R');

      const mismatch = reflowResult().seams.find(
        (s) => s.leftStallId === n2 && s.rightStallId === n3 && s.status === 'MISMATCH',
      );
      expect(mismatch).toBeDefined();
      expect(reflowResult().conflicts.some((c) => c.kind === 'CONNECTOR_MISMATCH')).toBe(true);

      actions.setFrame(n3, 'FR-D-L');
      const fixed = reflowResult().seams.find((s) => s.leftStallId === n2 && s.rightStallId === n3);
      expect(fixed?.status).toBe('OK');
      expect(fixed?.connectorSku).toBe('CON-EXP');
      expect(reflowResult().conflicts.some((c) => c.kind === 'CONNECTOR_MISMATCH')).toBe(false);
    });

    it('场景 5:applyRowTemplate 把整排换成带背板双开间,另一排不变', () => {
      actions.applyRowTemplate('row:NORTH', { frameSku: 'FR-D-R', backboardSku: 'BB-DOUBLE' });
      for (const sid of appStore.project.rows['row:NORTH'].stallIds) {
        expect(appStore.project.stalls[sid].frameSku).toBe('FR-D-R');
        expect(appStore.project.stalls[sid].backboardSku).toBe('BB-DOUBLE');
        expect(appStore.project.stalls[sid].dims.width).toBe(2);
      }
      const s1 = appStore.project.rows['row:SOUTH'].stallIds[0];
      expect(appStore.project.stalls[s1].frameSku).toBe('FR-S-STD');
    });

    it('场景 10:resolveByDepthShrink 返回 SolveResult 且冲突消除,一次撤销整体回退', () => {
      const s3 = stallIdByNo(appStore.project, 'S-03');
      actions.setFrame(s3, 'FR-D-COOK');
      const beforeErrors = reflowResult().conflicts.filter(
        (c) => c.severity === 'ERROR' && (c.kind === 'FOOTPRINT_OVERLAP' || c.kind === 'INSUFFICIENT_GAP'),
      );
      expect(beforeErrors.length).toBeGreaterThan(0);

      const result = actions.resolveByDepthShrink(s3);
      expect(result.resolved).toBe(true);
      expect(result.adjustments.length).toBeGreaterThan(0);
      const afterErrors = reflowResult().conflicts.filter(
        (c) => c.severity === 'ERROR' && (c.kind === 'FOOTPRINT_OVERLAP' || c.kind === 'INSUFFICIENT_GAP'),
      );
      expect(afterErrors).toHaveLength(0);

      // setFrame 与求解各占一个历史快照:撤销一次只回退求解,框架改动保留,
      // 但邻居进深回到求解前(样例 1.2)。
      const neighborId = result.adjustments[0].stallId;
      const neighborShrunk = appStore.project.stalls[neighborId].dims.depth;
      actions.undo();
      expect(appStore.project.stalls[s3].frameSku).toBe('FR-D-COOK');
      expect(appStore.project.stalls[neighborId].dims.depth).not.toBe(neighborShrunk);
      actions.redo();
      expect(appStore.project.stalls[neighborId].dims.depth).toBe(neighborShrunk);
      // 再撤销一次才回退框架选择。
      actions.undo();
      actions.undo();
      expect(appStore.project.stalls[s3].frameSku).not.toBe('FR-D-COOK');
    });

    it('updateStallDims 的 coalesce 合并连续编辑为一个快照,endStallDimsEdit 断开窗口', () => {
      const id = stallIdByNo(appStore.project, 'N-01');
      const initialDepth = appStore.project.stalls[id].dims.depth; // 样例为 1.2
      actions.updateStallDims(id, { depth: 0.9 }, true);
      actions.updateStallDims(id, { depth: 0.95 }, true);
      actions.updateStallDims(id, { depth: 1.0 }, true);
      expect(actions.canUndo()).toBe(true);

      // 三次合并为一次:撤销后直接回到初始进深。
      actions.undo();
      expect(appStore.project.stalls[id].dims.depth).toBe(initialDepth);

      // 断开 coalesce 窗后再编辑,产生独立的新快照。
      actions.endStallDimsEdit();
      actions.updateStallDims(id, { depth: 1.3 }, true);
      expect(actions.canUndo()).toBe(true);
      actions.undo();
      expect(appStore.project.stalls[id].dims.depth).toBe(initialDepth);
    });

    it('persist 写入 localStorage 后时间戳更新,loadProject 损坏存档不抛错', async () => {
      actions.persist();
      expect(mem.has('market-stall:v1')).toBe(true);
      expect(appStore.meta.lastSavedAt).not.toBeNull();

      const { loadProject } = await import('./persistence');
      mem.set('market-stall:v1', '{损坏的 json');
      expect(loadProject()).toBeNull();
    });
  });
});
