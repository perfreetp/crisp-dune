<script>
import { easings, segments, selectedSeg, setEasing } from './store';
import { EASING_PRESETS } from './easing';

const W = 240, H = 170, PAD = 22;
const YMIN = -0.4, YMAX = 1.4;

$: ez = $easings[$selectedSeg] || { x1: 0.33, y1: 0.33, x2: 0.67, y2: 0.67 };
$: seg = $segments[$selectedSeg];

const px = (x) => PAD + x * (W - PAD * 2);
const py = (y) => H - PAD - ((y - YMIN) / (YMAX - YMIN)) * (H - PAD * 2);
const invX = (v) => Math.min(1, Math.max(0, (v - PAD) / (W - PAD * 2)));
const invY = (v) => Math.min(YMAX, Math.max(YMIN, YMIN + ((H - PAD - v) / (H - PAD * 2)) * (YMAX - YMIN)));

let svg, dragging = null;

function down(which) {
  return (e) => {
    e.stopPropagation();
    e.preventDefault();
    dragging = which;
    svg.setPointerCapture && e.target.setPointerCapture(e.pointerId);
  };
}
function move(e) {
  if (!dragging) return;
  const r = svg.getBoundingClientRect();
  const cx = invX(e.clientX - r.left);
  const cy = invY(e.clientY - r.top);
  setEasing($selectedSeg, dragging === 'c1' ? { x1: cx, y1: cy } : { x2: cx, y2: cy });
}
function up() { dragging = null; }

$: path = `M ${px(0)} ${py(0)} C ${px(ez.x1)} ${py(ez.y1)}, ${px(ez.x2)} ${py(ez.y2)}, ${px(1)} ${py(1)}`;
</script>

<div class="ez">
  <div class="ezhead">
    <span class="title">缓动曲线 · {seg ? seg.name : ''}段(帧 {seg ? seg.a.frame : ''}→{seg ? seg.b.frame : ''})</span>
    <div class="presets">
      {#each EASING_PRESETS as p}
        <button on:click={() => setEasing($selectedSeg, p)}>{p.name}</button>
      {/each}
    </div>
  </div>
  <svg
    bind:this={svg}
    viewBox="0 0 {W} {H}"
    on:pointermove={move}
    on:pointerup={up}
    on:pointerleave={up}
  >
    <!-- 网格 -->
    <line x1={PAD} y1={py(0)} x2={W - PAD} y2={py(0)} class="grid" />
    <line x1={PAD} y1={py(1)} x2={W - PAD} y2={py(1)} class="grid" />
    <line x1={px(0)} y1={PAD} x2={px(0)} y2={H - PAD} class="grid" />
    <line x1={px(1)} y1={PAD} x2={px(1)} y2={H - PAD} class="grid" />
    <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} class="diag" />
    <text x={px(0)} y={H - 6} class="ax">0%</text>
    <text x={px(1) - 18} y={H - 6} class="ax">100%</text>
    <text x={4} y={py(1) + 4} class="ax">进度</text>
    <!-- 控制柄连线 -->
    <line x1={px(0)} y1={py(0)} x2={px(ez.x1)} y2={py(ez.y1)} class="handle-line" />
    <line x1={px(1)} y1={py(1)} x2={px(ez.x2)} y2={py(ez.y2)} class="handle-line" />
    <path d={path} class="curve" />
    <circle cx={px(ez.x1)} cy={py(ez.y1)} r="7" class="cp c1" on:pointerdown={down('c1')} />
    <circle cx={px(ez.x2)} cy={py(ez.y2)} r="7" class="cp c2" on:pointerdown={down('c2')} />
  </svg>
  <div class="ezval">
    cubic-bezier({ez.x1.toFixed(2)}, {ez.y1.toFixed(2)}, {ez.x2.toFixed(2)}, {ez.y2.toFixed(2)})
  </div>
</div>

<style>
  .ez { background: #171c26; border-radius: 10px; padding: 10px 12px; }
  .ezhead { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; }
  .title { font-size: 12px; color: #9fb0c8; }
  .presets { display: flex; gap: 4px; flex-wrap: wrap; }
  .presets button {
    background: #232b3a; color: #c6d2e2; border: 1px solid #2f3a4e;
    border-radius: 4px; font-size: 11px; padding: 2px 8px; cursor: pointer;
  }
  .presets button:hover { background: #2c3648; }
  svg { width: 100%; max-width: 300px; display: block; margin: 6px auto 0; touch-action: none; }
  .grid { stroke: #2a3345; stroke-width: 1; }
  .diag { stroke: #2a3345; stroke-dasharray: 3 3; }
  .ax { fill: #5f6b80; font-size: 9px; }
  .curve { stroke: #5fd0a5; stroke-width: 2.5; fill: none; }
  .handle-line { stroke: #4a5670; stroke-width: 1; }
  .cp { cursor: grab; stroke: #11151c; stroke-width: 2; }
  .c1 { fill: #ffb454; }
  .c2 { fill: #6fb7ff; }
  .ezval { font-size: 10px; color: #5f6b80; text-align: center; margin-top: 2px; }
</style>
