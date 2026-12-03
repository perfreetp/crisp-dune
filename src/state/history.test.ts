import { describe, expect, it } from 'vitest';
import { Coalescer, createHistory, pushSnapshot, redo, undo } from './history';
import { makeProject, withStallDims } from '@/domain/testHelpers';

describe('history 快照式撤销重做', () => {
  it('undo/redo 在快照间切换', () => {
    let project = makeProject();
    let history = createHistory();
    const original = structuredClone(project);

    const edited = withStallDims(project, Object.keys(project.stalls)[0], { depth: 1.5 });
    history = pushSnapshot(history, project);
    project = edited;

    const u = undo(history, project);
    expect(u).not.toBeNull();
    expect(u!.project).toEqual(original);

    const r = redo(u!.history, u!.project);
    expect(r).not.toBeNull();
    expect(r!.project).toEqual(edited);
  });

  it('无历史时 undo 返回 null', () => {
    const project = makeProject();
    expect(undo(createHistory(), project)).toBeNull();
  });

  it('Coalescer 在时间窗内合并、超时不合并', () => {
    const c = new Coalescer(300);
    expect(c.shouldCoalesce('dims:x', 0)).toBe(false);
    expect(c.shouldCoalesce('dims:x', 100)).toBe(true);
    expect(c.shouldCoalesce('dims:x', 400)).toBe(false);
    expect(c.shouldCoalesce('frame:x', 450)).toBe(false); // label 变了也不合并
  });
});
