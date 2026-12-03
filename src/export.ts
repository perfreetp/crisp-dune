import { store } from './store.js';
import { LEVEL_NAMES } from './types.js';
import { getPreset } from './robot/presets.js';

/**
 * 导出警示分区与落红作业点,交给产线规划做选型和底座位置评估。
 */
export function exportForLinePlanning() {
  const warningZones = [...store.cells.values()]
    .filter((c) => c.level >= 2)
    .map((c) => ({
      cell: { ix: c.ix, iy: c.iy, iz: c.iz },
      level: c.level,
      levelName: LEVEL_NAMES[c.level],
      minManipulability: Number(c.minManip.toFixed(4)),
      minJointMargin: Number(c.minMargin.toFixed(4)),
      sampleCount: c.count,
      nearestSingularConfigDeg: c.singularConfig.map((v) => Number(v.toFixed(2))),
    }));

  const evals = store.evalAllPoints();
  const redPoints = evals
    .filter((e) => e.reachable && e.level !== null && e.level >= 2)
    .map((e) => ({
      name: e.point.name,
      position: { x: e.point.x, y: e.point.y, z: e.point.z },
      level: e.level,
      levelName: e.level !== null ? LEVEL_NAMES[e.level] : null,
      minManipulability: e.minManip !== null ? Number(e.minManip.toFixed(4)) : null,
      nearestSingularConfigDeg: e.singularConfig?.map((v) => Number(v.toFixed(2))) ?? null,
    }));
  const unreachablePoints = evals
    .filter((e) => !e.reachable)
    .map((e) => ({ name: e.point.name, position: { x: e.point.x, y: e.point.y, z: e.point.z } }));

  const payload = {
    generatedAt: new Date().toISOString(),
    robot: getPreset(store.params.robotId).name,
    params: store.params,
    summary: {
      totalCells: store.cells.size,
      warningCells: warningZones.length,
      redPointCount: redPoints.length,
      unreachablePointCount: unreachablePoints.length,
    },
    warningZones,
    redPoints,
    unreachablePoints,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `warning-zones-${store.params.robotId}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
