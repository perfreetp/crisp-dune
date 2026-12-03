<script>
import {
  keyframes, segments, equip, currentFrame, playing,
  selectedKfId, selectedSeg, moveKeyframe,
  applyEquipEdge, shiftEquip, rebindEquip, TOTAL_FRAMES,
} from './store';

let tl;
let width = 800;
const PAD = 14;

$: x = (f) => PAD + (f / TOTAL_FRAMES) * (width - PAD * 2);
$: f2x = (clientX) => {
  const r = tl.getBoundingClientRect();
  return ((clientX - r.left - PAD) / (width - PAD * 2)) * TOTAL_FRAMES;
};

let dragState = null;

function snapshot() {
  const frames = {};
  for (const k of $keyframes) frames[k.id] = k.frame;
  return { start: $equip.start, end: $equip.end, frames };
}

function onWinMove(e) {
  if (!dragState) return;
  const f = f2x(e.clientX);
  if (dragState.type === 'kf') {
    moveKeyframe(dragState.id, f);
  } else if (dragState.type === 'edge') {
    applyEquipEdge(dragState.snap, dragState.edge, f);
  } else if (dragState.type === 'band') {
    shiftEquip(dragState.snap, f - dragState.grabOffset);
  } else if (dragState.type === 'scrub') {
    currentFrame.set(Math.min(TOTAL_FRAMES, Math.max(0, f)));
  }
}

function onWinUp() {
  if (dragState && (dragState.type === 'edge' || dragState.type === 'band')) rebindEquip();
  dragState = null;
}

function startKf(e, id) {
  e.stopPropagation();
  selectedKfId.set(id);
  playing.set(false);
  dragState = { type: 'kf', id };
}
function startEdge(e, edge) {
  e.stopPropagation();
  playing.set(false);
  dragState = { type: 'edge', edge, snap: snapshot() };
}
function startBand(e) {
  e.stopPropagation();
  playing.set(false);
  dragState = { type: 'band', snap: snapshot(), grabOffset: f2x(e.clientX) - $equip.start };
}
function startScrub(e) {
  playing.set(false);
  currentFrame.set(Math.min(TOTAL_FRAMES, Math.max(0, f2x(e.clientX))));
  dragState = { type: 'scrub' };
}
function pickSeg(i) {
  selectedSeg.set(i);
}

const segColors = ['#3b6ea5', '#8a5fbf', '#3f9e6d'];
</script>

<svelte:window on:pointermove={onWinMove} on:pointerup={onWinUp} />

<div class="tl" bind:this={tl} bind:clientWidth={width}>
  <!-- 标尺 -->
  <div class="row ruler" on:pointerdown={startScrub}>
    {#each Array(TOTAL_FRAMES / 5 + 1) as _, i}
      <span class="tick" style="left:{x(i * 5)}px">{i * 5}</span>
    {/each}
  </div>

  <!-- 阶段段 -->
  <div class="row phases">
    {#each $segments as seg}
      <div
        class="phase"
        class:segSel={$selectedSeg === seg.i}
        style="left:{x(seg.a.frame)}px; width:{x(seg.b.frame) - x(seg.a.frame)}px; background:{segColors[seg.i % 3]};"
        on:pointerdown={(e) => { e.stopPropagation(); pickSeg(seg.i); startScrub(e); }}
        title="点击选中该段(下方调缓动)"
      >
        {seg.name} · {seg.b.frame - seg.a.frame}帧
      </div>
    {/each}
  </div>

  <!-- 关键帧 -->
  <div class="row kfs">
    {#each $keyframes as kf}
      <div
        class="kf"
        class:sel={$selectedKfId === kf.id}
        style="left:{x(kf.frame)}px"
        on:pointerdown={(e) => startKf(e, kf.id)}
        title="{kf.name} · 帧{kf.frame} · 拖动改节奏"
      >
        <span class="diamond"></span>
        <span class="kfname">{kf.name}</span>
      </div>
    {/each}
  </div>

  <!-- 器械运动区间色带 -->
  <div class="row equiprow">
    <div
      class="band"
      style="left:{x($equip.start)}px; width:{x($equip.end) - x($equip.start)}px"
      on:pointerdown={startBand}
      title="杠铃/配重位移区间 · 拖边改长度(覆盖关键帧重排节奏)· 拖中间平移"
    >
      <div class="edge l" on:pointerdown={(e) => startEdge(e, 'start')}></div>
      <div class="edge r" on:pointerdown={(e) => startEdge(e, 'end')}></div>
      <span class="bandlabel">
        杠铃位移 {$equip.start}→{$equip.end}
        {#if $equip.bindStart}🔗起{/if}{#if $equip.bindEnd}🔗止{/if}
      </span>
    </div>
  </div>

  <!-- 播放头 -->
  <div class="playhead" style="left:{x($currentFrame)}px">
    <div class="phcap">{Math.round($currentFrame)}</div>
  </div>
</div>

<style>
  .tl {
    position: relative;
    user-select: none;
    background: #171c26;
    border-radius: 10px;
    padding: 4px 0 6px;
  }
  .row { position: relative; margin: 0 0; }
  .ruler { height: 22px; cursor: ew-resize; }
  .tick {
    position: absolute; top: 4px; transform: translateX(-50%);
    font-size: 10px; color: #5f6b80;
  }
  .phases { height: 26px; }
  .phase {
    position: absolute; top: 2px; height: 22px;
    border-radius: 5px; opacity: 0.75;
    color: #eef3fa; font-size: 11px; line-height: 22px;
    text-align: center; overflow: hidden; white-space: nowrap;
    cursor: pointer; border: 1px solid transparent;
  }
  .phase.segSel { opacity: 1; border-color: #fff3; box-shadow: inset 0 0 0 1px #fff2; }
  .kfs { height: 34px; }
  .kf {
    position: absolute; top: 0; transform: translateX(-50%);
    display: flex; flex-direction: column; align-items: center;
    cursor: ew-resize; padding: 0 8px;
  }
  .diamond {
    width: 12px; height: 12px; margin-top: 2px;
    background: #ffb454; transform: rotate(45deg);
    border: 2px solid #11151c; border-radius: 2px;
  }
  .kf.sel .diamond { background: #5fd0a5; box-shadow: 0 0 8px #5fd0a5aa; }
  .kfname { font-size: 10px; color: #9fb0c8; margin-top: 3px; white-space: nowrap; }
  .kf.sel .kfname { color: #5fd0a5; }
  .equiprow { height: 30px; }
  .band {
    position: absolute; top: 4px; height: 22px;
    background: linear-gradient(90deg, #b8862fcc, #e0a83ccc);
    border-radius: 5px; cursor: grab;
    display: flex; align-items: center; justify-content: center;
  }
  .bandlabel { font-size: 10px; color: #1d1607; font-weight: 600; white-space: nowrap; pointer-events: none; }
  .edge {
    position: absolute; top: -3px; width: 10px; height: 28px;
    background: #e8c06a; border-radius: 3px; cursor: ew-resize;
    border: 1px solid #11151c;
  }
  .edge.l { left: -5px; }
  .edge.r { right: -5px; }
  .playhead {
    position: absolute; top: 0; bottom: 0; width: 0;
    border-left: 2px solid #ff5f56; pointer-events: none;
  }
  .phcap {
    position: absolute; top: -2px; left: -12px;
    font-size: 9px; color: #fff; background: #ff5f56;
    border-radius: 3px; padding: 0 3px; min-width: 18px; text-align: center;
  }
</style>
