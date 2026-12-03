<script lang="ts">
  import { store } from '../lib/store.svelte';

  let renameText = $state('');

  function saveAs() {
    const name = window.prompt('对比方案名称', `对比方案 ${store.schemes.length + 1}`);
    if (name !== null) store.saveAsScheme(name);
  }
</script>

<header class="topbar">
  <h1>叶片吊装布置校核系统</h1>
  <button
    class="lock-pill {store.scheme.rotorLocked ? 'locked' : 'unlocked'}"
    onclick={() => store.toggleLock()}
    title="切换叶轮锁定状态"
  >
    {store.scheme.rotorLocked ? '🔒 叶轮已锁定' : '🔓 叶轮未锁定'}
  </button>
  <input
    type="range"
    min="-180"
    max="180"
    value={store.scheme.rotorAzimuth}
    disabled={store.scheme.rotorLocked}
    oninput={(e) => store.setAzimuth(Number(e.currentTarget.value))}
    title="叶轮方位角（未锁定时可整体转动）"
  />
  <span class="mono muted">{store.scheme.rotorAzimuth.toFixed(0)}°</span>

  <div style="flex:1"></div>

  <input
    type="text"
    placeholder={store.scheme.name}
    bind:value={renameText}
    onchange={() => store.renameCurrentScheme(renameText)}
    style="width:150px"
  />
  <button class="primary" onclick={() => store.saveScheme()}>保存方案</button>
  <button onclick={saveAs}>另存对比</button>
</header>
