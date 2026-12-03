<script>
import { selectedKf, updatePoseAngles, heelShare } from './store';

const JOINTS = [
  { key: 'hip', name: '髋', min: 25, max: 178 },
  { key: 'knee', name: '膝', min: 40, max: 178 },
  { key: 'ankle', name: '踝', min: 55, max: 95 },
];

function setAngle(kfId, field, v) {
  updatePoseAngles(kfId, { [field]: Number(v) });
}
</script>

<div class="panel">
  <div class="phead">
    <span class="ptitle">关键帧「{$selectedKf.name}」· 帧 {$selectedKf.frame}</span>
    <span class="pcue">{$selectedKf.cue}</span>
  </div>

  {#each JOINTS as j}
    {@const vL = $selectedKf.pose[j.key + 'L']}
    {@const vR = $selectedKf.pose[j.key + 'R']}
    {@const diff = Math.round(vL - vR)}
    <div class="jrow">
      <span class="jname">{j.name}</span>
      <label>
        左
        <input type="range" min={j.min} max={j.max} step="0.5" value={vL}
          on:input={(e) => setAngle($selectedKf.id, j.key + 'L', e.target.value)} />
        <input class="num" type="number" min={j.min} max={j.max} value={Math.round(vL)}
          on:change={(e) => setAngle($selectedKf.id, j.key + 'L', e.target.value)} />
      </label>
      <label>
        右
        <input type="range" min={j.min} max={j.max} step="0.5" value={vR}
          on:input={(e) => setAngle($selectedKf.id, j.key + 'R', e.target.value)} />
        <input class="num" type="number" min={j.min} max={j.max} value={Math.round(vR)}
          on:change={(e) => setAngle($selectedKf.id, j.key + 'R', e.target.value)} />
      </label>
      <span class="diff" class:warn={Math.abs(diff) >= 5}>
        Δ {diff > 0 ? '+' : ''}{diff}°
      </span>
    </div>
  {/each}

  <div class="jrow force">
    <span class="jname">受力</span>
    <label>
      后跟 {Math.round($heelShare * 100)}%
      <input type="range" min="0.3" max="0.85" step="0.01" value={$heelShare}
        on:input={(e) => heelShare.set(Number(e.target.value))} />
    </label>
    <span class="hint">前掌 {Math.round((1 - $heelShare) * 100)}%(底部帧脚掌压力分布)</span>
  </div>
</div>

<style>
  .panel { background: #171c26; border-radius: 10px; padding: 10px 14px; }
  .phead { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; }
  .ptitle { font-size: 13px; color: #e8eef7; font-weight: 600; }
  .pcue { font-size: 11px; color: #7c8ba3; }
  .jrow { display: flex; align-items: center; gap: 10px; margin: 6px 0; flex-wrap: wrap; }
  .jname { width: 26px; font-size: 13px; color: #ffb454; font-weight: 600; }
  label { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #9fb0c8; }
  input[type='range'] { width: 110px; accent-color: #5fd0a5; }
  .num {
    width: 52px; background: #0f141d; color: #e8eef7;
    border: 1px solid #2f3a4e; border-radius: 4px; font-size: 11px; padding: 2px 4px;
  }
  .diff { font-size: 11px; color: #5f6b80; min-width: 48px; }
  .diff.warn { color: #ff7a59; font-weight: 700; }
  .force { border-top: 1px solid #232b3a; padding-top: 8px; margin-top: 10px; }
  .force .jname { color: #ffd75e; }
  .hint { font-size: 10px; color: #5f6b80; }
</style>
