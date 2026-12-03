import { describe, expect, it } from 'vitest';
import { portsCompatible, evaluateSeam, seamToConflict } from './connector';
import { makeProject, withFrame } from './testHelpers';

describe('connector 连接件兼容性', () => {
  it('白名单端口组合判 OK', () => {
    expect(portsCompatible('NONE', 'NONE')).toBe(true);
    expect(portsCompatible('RIGHT', 'LEFT')).toBe(true);
  });

  it('非法组合判 MISMATCH', () => {
    expect(portsCompatible('RIGHT', 'NONE')).toBe(false);
    expect(portsCompatible('NONE', 'LEFT')).toBe(false);
    expect(portsCompatible('LEFT', 'RIGHT')).toBe(false);
    expect(portsCompatible('RIGHT', 'RIGHT')).toBe(false);
  });

  it('实际接缝:单开间之间为平接 OK', () => {
    const project = makeProject();
    const row = project.rows['row:NORTH'];
    const left = project.stalls[row.stallIds[0]];
    const right = project.stalls[row.stallIds[1]];
    const seam = evaluateSeam(left, right, row.id, 0, 1, project.catalog);
    expect(seam.status).toBe('OK');
    expect(seam.connectorSku).toBeUndefined();
  });

  it('右扩展口双开间相邻左扩展口双开间 -> 扩展连接件 OK', () => {
    let p = makeProject();
    const row = p.rows['row:NORTH'];
    const a = row.stallIds[0];
    const b = row.stallIds[1];
    p = withFrame(p, a, 'FR-D-R');
    p = withFrame(p, b, 'FR-D-L');
    const seam = evaluateSeam(p.stalls[a], p.stalls[b], row.id, 0, 2, p.catalog);
    expect(seam.status).toBe('OK');
    expect(seam.connectorSku).toBe('CON-EXP');
  });

  it('两个右扩展口双开间相邻 -> MISMATCH 且冲突带两摊与端口', () => {
    let p = makeProject();
    const row = p.rows['row:NORTH'];
    const a = row.stallIds[0];
    const b = row.stallIds[1];
    p = withFrame(p, a, 'FR-D-R');
    p = withFrame(p, b, 'FR-D-R');
    const seam = evaluateSeam(p.stalls[a], p.stalls[b], row.id, 0, 2, p.catalog);
    expect(seam.status).toBe('MISMATCH');
    const conflict = seamToConflict(seam);
    expect(conflict.kind).toBe('CONNECTOR_MISMATCH');
    expect(conflict.stallIds).toEqual([a, b]);
    expect(conflict.detail).toMatchObject({ leftPort: 'RIGHT', rightPort: 'NONE' });
  });
});
