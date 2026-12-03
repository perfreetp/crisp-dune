<script lang="ts">
  import type { PointType } from '../lib/types';
  import { store } from '../lib/store.svelte';
  import { parseBladeModel } from '../lib/importer';
  import { formatCoord } from '../lib/math';

  let { ondroprequest } = $props<{
    ondroprequest: (e: CustomEvent<PointType>) => void;
  }>();

  const library: Array<{ type: PointType; label: string; color: string; desc: string }> = [
    { type: 'main', label: '主吊点', color: '#ff8c1f', desc: '主受力，优先吸附主梁' },
    { type: 'aux', label: '辅吊点', color: '#33b8eb', desc: '辅助抬吊 / 翻身' },
    { type: 'guide', label: '导向点', color: '#f2d952', desc: '缆风导向定位' },
  ];

  function startDrag(type: PointType) {
    ondroprequest(new CustomEvent('drop', { detail: type }));
  }

  function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const model = parseBladeModel(String(reader.result), file.name);
        store.loadBlade(model);
      } catch (err) {
        alert(`导入失败：${(err as Error).message}`);
      }
    };
    reader.readAsText(file);
    input.value = '';
  }

  const typeName: Record<PointType, string> = { main: '主', aux: '辅', guide: '导' };
</script>

<aside class="sidebar left">
  <div class="card">
    <h2>叶片分段模型</h2>
    <div class="muted" style="margin-bottom:6px">{store.blade.name}</div>
    <div class="muted">总长 {store.blade.length} m · {store.blade.segments.length} 个分段</div>
    <input type="file" accept=".json,application/json" onchange={onFile} style="margin-top:8px;width:100%" />
  </div>

  <div class="card">
    <h2>分段（叶根 → 叶尖）</h2>
    <div class="scrollbox">
      {#each store.blade.segments as seg (seg.id)}
        <div
          class="list-item"
          role="button"
          tabindex="0"
          onclick={() => store.requestFocus(seg.id)}
          onkeydown={(e) => { if (e.key === 'Enter') store.requestFocus(seg.id); }}
        >
          <span>{seg.name}</span>
          <span class="muted mono">{seg.rStart}–{seg.rEnd}m</span>
        </div>
      {/each}
    </div>
  </div>

  <div class="card">
    <h2>吊点库（拖放到叶片）</h2>
    {#each library as item (item.type)}
      <div
        class="drag-item"
        role="button"
        tabindex="0"
        draggable="true"
        onclick={() => startDrag(item.type)}
        onkeydown={(e) => { if (e.key === 'Enter') startDrag(item.type); }}
        ondragstart={(e) => {
          e.dataTransfer?.setData('application/x-lift-point', item.type);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
        }}
      >
        <span class="dot" style={`background:${item.color}`}></span>
        <div>
          <div>{item.label}</div>
          <div class="muted" style="font-size:11px">{item.desc}</div>
        </div>
      </div>
    {/each}
    <div class="muted" style="font-size:11px">直接拖到三维叶片上放置；或点选后在叶片上点击。落点自动吸附主梁或蒙皮。</div>
  </div>

  <div class="card">
    <h2>已布置吊点（{store.scheme.points.length}）</h2>
    <div class="scrollbox">
      {#each store.scheme.points as p (p.id)}
        <div
          class="list-item {store.selectedPointId === p.id ? 'selected' : ''} {p.angleInvalid ? 'invalid' : ''}"
          role="button"
          tabindex="0"
          onclick={() => store.selectPoint(p.id === store.selectedPointId ? null : p.id)}
          onkeydown={(e) => { if (e.key === 'Enter') store.selectPoint(p.id === store.selectedPointId ? null : p.id); }}
        >
          <span>
            <span class="badge">{typeName[p.type]}</span>
            {p.name}
            {#if p.angleInvalid}<span class="badge invalid">角度超限</span>{/if}
          </span>
          <span style="display:flex;gap:6px;align-items:center">
            <span class="badge {p.surface}">{p.surface === 'spar' ? '主梁' : '蒙皮'}</span>
            <button
              class="danger"
              onclick={(e) => { e.stopPropagation(); store.removePoint(p.id); }}
            >×</button>
          </span>
        </div>
        {#if store.selectedPointId === p.id}
          <div class="mono muted" style="padding:2px 8px 6px">
            r = {p.station.toFixed(2)} m<br />
            坐标 {formatCoord(p.position)}<br />
            吊索夹角 {p.slingAngle?.toFixed(1) ?? '--'}°
            （允许 {store.scheme.crane.minSlingAngle}–{store.scheme.crane.maxSlingAngle}°）
          </div>
        {/if}
      {/each}
      {#if store.scheme.points.length === 0}
        <div class="muted">暂无吊点</div>
      {/if}
    </div>
  </div>
</aside>
