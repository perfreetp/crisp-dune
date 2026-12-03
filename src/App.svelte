<script>
import { onMount, onDestroy } from 'svelte';
import { get } from 'svelte/store';
import PoseCanvas from './lib/PoseCanvas.svelte';
import Timeline from './lib/Timeline.svelte';
import EasingEditor from './lib/EasingEditor.svelte';
import AnglePanel from './lib/AnglePanel.svelte';
import {
  keyframes, segments, easings, equip, currentFrame, playing,
  onionSkin, showForce, heelShare, stepKeyframe,
  TOTAL_FRAMES, FPS,
} from './lib/store';
import { buildMarkdown, buildJSON, download } from './lib/exportDoc';

let raf, last = 0;
function loop(t) {
  if (get(playing)) {
    const dt = Math.min(0.1, (t - last) / 1000);
    currentFrame.update((f) => {
      let nf = f + dt * FPS;
      return nf >= TOTAL_FRAMES ? 0 : nf; // 循环播放
    });
  }
  last = t;
  raf = requestAnimationFrame(loop);
}
onMount(() => { raf = requestAnimationFrame(loop); });
onDestroy(() => cancelAnimationFrame(raf));

function togglePlay() { playing.update((p) => !p); }
function onKey(e) {
  if (e.code === 'Space' && e.target.tagName !== 'INPUT') {
    e.preventDefault();
    togglePlay();
  }
}

function state() {
  return {
    kfs: get(keyframes), segs: get(segments), eas: get(easings),
    eq: get(equip), heelShare: get(heelShare),
    totalFrames: TOTAL_FRAMES, fps: FPS,
  };
}
function exportMd() {
  download(`深蹲动作节奏说明_${Date.now()}.md`, buildMarkdown(state()));
}
function exportJson() {
  download(`squat_timeline_${Date.now()}.json`, buildJSON(state()), 'application/json');
}
</script>

<svelte:window on:keydown={onKey} />

<header>
  <h1>深蹲动作时间轴 <span>私教评审工具</span></h1>
  <div class="transport">
    <button on:click={() => stepKeyframe(-1)} title="上一关键帧(叠影对比)">⏮</button>
    <button class="play" on:click={togglePlay}>{$playing ? '⏸ 暂停' : '▶ 播放'}</button>
    <button on:click={() => stepKeyframe(1)} title="下一关键帧">⏭</button>
    <span class="fr">帧 {Math.round($currentFrame)} / {TOTAL_FRAMES} · {FPS}fps</span>
    <label class="tog"><input type="checkbox" bind:checked={$onionSkin} /> 叠影</label>
    <label class="tog"><input type="checkbox" bind:checked={$showForce} /> 受力</label>
    <button class="exp" on:click={exportMd}>导出评审说明 (.md)</button>
    <button class="exp" on:click={exportJson}>导出数据 (.json)</button>
  </div>
</header>

<main>
  <section class="left">
    <PoseCanvas />
    <p class="tip">拖动绿色髋柄 / 橙色膝柄可直接改姿态;角度数字实时联动</p>
  </section>
  <section class="right">
    <AnglePanel />
    <EasingEditor />
  </section>
  <section class="bottom">
    <Timeline />
  </section>
</main>

<style>
  header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 18px; flex-wrap: wrap; gap: 8px;
  }
  h1 { font-size: 17px; color: #e8eef7; margin: 0; font-weight: 600; }
  h1 span { font-size: 12px; color: #7c8ba3; font-weight: 400; margin-left: 8px; }
  .transport { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  button {
    background: #232b3a; color: #e8eef7; border: 1px solid #2f3a4e;
    border-radius: 6px; padding: 5px 12px; font-size: 12px; cursor: pointer;
  }
  button:hover { background: #2c3648; }
  .play { background: #2f6b4f; border-color: #3f8a68; min-width: 76px; }
  .play:hover { background: #38805f; }
  .exp { background: #3a4a6b; border-color: #4a5f8a; }
  .fr { font-size: 12px; color: #9fb0c8; min-width: 120px; }
  .tog { font-size: 12px; color: #9fb0c8; display: flex; align-items: center; gap: 4px; }
  main {
    display: grid; gap: 12px; padding: 0 18px 16px;
    grid-template-columns: 464px 1fr;
    grid-template-rows: auto auto;
  }
  .left { grid-row: 1; }
  .right { grid-row: 1; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .bottom { grid-column: 1 / -1; }
  .tip { font-size: 11px; color: #5f6b80; margin: 6px 4px 0; }
</style>
