<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { formatCoord } from '../lib/math';

  const contactCount = $derived(store.collision.contacts.length);
</script>

<div class="hud">
  <div>
    吊点：<b>{store.scheme.points.length}</b> 个
    ｜碰撞分段：
    <b class={contactCount ? 'warn' : 'ok'}>{contactCount}</b>
    ｜吊篮间隙：
    <b class={store.basketGap < 0.5 ? 'warn' : 'ok'}>{store.basketGap.toFixed(2)} m</b>
  </div>
  {#if store.hoverPick}
    <div>
      预览落点 r={store.hoverPick.station.toFixed(2)} m
      （{store.hoverPick.surface === 'spar' ? '主梁' : '蒙皮'}）
      {formatCoord(store.hoverPick.point)}
    </div>
  {/if}
  {#if store.selectedPointId}
    {@const p = store.scheme.points.find((x) => x.id === store.selectedPointId)}
    {#if p}
      <div>
        选中 {p.name}：{formatCoord(p.position)}
        ｜吊索夹角 {p.slingAngle?.toFixed(1) ?? '--'}°
        {#if p.angleInvalid}<span class="warn">（超角度范围）</span>{/if}
      </div>
    {/if}
  {/if}
</div>
