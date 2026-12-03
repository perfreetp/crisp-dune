<script lang="ts">
  import { store } from '../lib/store.svelte';

  const crane = $derived(store.scheme.crane);
  const basket = $derived(store.scheme.basket);
  const contacts = $derived(store.collision.contacts);
</script>

<aside class="sidebar right">
  <div class="card">
    <h2>吊机与吊臂</h2>
    <div class="row">
      <label>吊臂仰角</label>
      <input
        type="range" min="10" max="85" step="0.5"
        value={crane.jibAngle}
        oninput={(e) => store.setCrane({ jibAngle: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.jibAngle.toFixed(1)}°</span>
    </div>
    <div class="row">
      <label>底座 X</label>
      <input
        type="range" min="-10" max="40" step="0.5"
        value={crane.baseX}
        oninput={(e) => store.setCrane({ baseX: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.baseX.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>底座 Y</label>
      <input
        type="range" min="-40" max="10" step="0.5"
        value={crane.baseY}
        oninput={(e) => store.setCrane({ baseY: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.baseY.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>桅杆高度</label>
      <input
        type="range" min="6" max="30" step="0.5"
        value={crane.mastHeight}
        oninput={(e) => store.setCrane({ mastHeight: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.mastHeight.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>吊臂长度</label>
      <input
        type="range" min="12" max="45" step="0.5"
        value={crane.jibLength}
        oninput={(e) => store.setCrane({ jibLength: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.jibLength.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>夹角下限</label>
      <input
        type="range" min="0" max="45" step="1"
        value={crane.minSlingAngle}
        oninput={(e) => store.setCrane({ minSlingAngle: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.minSlingAngle}°</span>
    </div>
    <div class="row">
      <label>夹角上限</label>
      <input
        type="range" min="30" max="90" step="1"
        value={crane.maxSlingAngle}
        oninput={(e) => store.setCrane({ maxSlingAngle: Number(e.currentTarget.value) })}
      />
      <span class="val">{crane.maxSlingAngle}°</span>
    </div>
    {#if store.scheme.points.length > 2}
      <div class="muted" style="font-size:11px;margin-top:4px">
        吊点 {store.scheme.points.length} 个（&gt;2）：已按受力线连成吊装示意
      </div>
    {/if}
  </div>

  <div class="card">
    <h2>检修吊篮平台</h2>
    <div class="row">
      <label>平台高度</label>
      <input
        type="range" min="-12" max="12" step="0.1"
        value={basket.height}
        oninput={(e) => store.setBasket({ height: Number(e.currentTarget.value) })}
      />
      <span class="val">{basket.height.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>伸出距离</label>
      <input
        type="range" min="0.5" max="10" step="0.1"
        value={basket.reach}
        oninput={(e) => store.setBasket({ reach: Number(e.currentTarget.value) })}
      />
      <span class="val">{basket.reach.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>展向位置</label>
      <input
        type="range" min="0" max={store.blade.length} step="0.5"
        value={basket.station}
        oninput={(e) => store.setBasket({ station: Number(e.currentTarget.value) })}
      />
      <span class="val">{basket.station.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>平台长度</label>
      <input
        type="range" min="2" max="12" step="0.5"
        value={basket.length}
        oninput={(e) => store.setBasket({ length: Number(e.currentTarget.value) })}
      />
      <span class="val">{basket.length.toFixed(1)} m</span>
    </div>
    <div class="row">
      <label>与叶片间隙</label>
      <span class="val {store.basketGap < 0.5 ? 'warn' : 'ok'}" style="flex:1">
        {store.basketGap.toFixed(2)} m
      </span>
    </div>
    <div class="muted" style="font-size:11px">间隙 &lt; 0.5 m 标红预警（间隙为负表示包围盒已相交）</div>
  </div>

  <div class="card">
    <h2>碰撞检查（包围盒逐段比对）</h2>
    {#if contacts.length === 0}
      <div class="muted">✓ 未检测到设备与叶片分段包围盒相交</div>
    {:else}
      <div class="scrollbox">
        {#each contacts as c, i (i)}
          <div
            class="list-item invalid"
            role="button"
            tabindex="0"
            onclick={() => store.requestFocus(c.segmentId)}
            onkeydown={(e) => { if (e.key === 'Enter') store.requestFocus(c.segmentId); }}
          >
            <span>
              <span class="badge invalid">接触</span>
              {c.segmentName}
            </span>
            <span class="muted mono">{c.equipment} · {c.penetration.toFixed(2)}m</span>
          </div>
        {/each}
      </div>
      <div class="muted" style="font-size:11px;margin-top:4px">点击条目跳到对应分段视角，场景中该分段红色高亮。</div>
    {/if}
  </div>

  <div class="card">
    <h2>方案库（{store.schemes.length}）</h2>
    {#each store.schemes as s (s.id)}
      <div class="scheme-item {store.activeSchemeId === s.id ? 'active' : ''}">
        <button style="flex:1;text-align:left" onclick={() => store.switchScheme(s.id)}>
          {s.name}
          <span class="muted mono">（{s.points.length} 点）</span>
        </button>
        <button class="danger" onclick={() => store.deleteScheme(s.id)}>×</button>
      </div>
    {/each}
    {#if store.schemes.length === 0}
      <div class="muted">顶部“保存方案 / 另存对比”后在此切换</div>
    {/if}
  </div>

  <div class="card">
    <h2>操作日志</h2>
    <div class="log">
      {#each store.log as line, i (i)}
        <div>{line}</div>
      {/each}
    </div>
  </div>
</aside>

<style>
  .ok { color: var(--ok); }
  .warn { color: var(--danger); }
</style>
