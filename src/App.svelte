<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte';
  import { PickScene } from './engine/pickScene';
  import TopBar from './components/TopBar.svelte';
  import LeftPanel from './components/LeftPanel.svelte';
  import RightPanel from './components/RightPanel.svelte';
  import ViewHud from './components/ViewHud.svelte';

  let canvas = $state<HTMLCanvasElement | null>(null);
  let scene = $state<PickScene | null>(null);

  onMount(() => {
    if (!canvas) return;
    const s = new PickScene(canvas);
    scene = s;
    // 当 store 中叶片被替换（导入新模型）时重建网格
    let lastBladeName = store.blade.name;
    const timer = setInterval(() => {
      if (store.blade.name !== lastBladeName) {
        lastBladeName = store.blade.name;
        s.reloadBlade();
      }
    }, 300);
    return () => {
      clearInterval(timer);
      s.destroy();
    };
  });

  /** 供左侧拖放库调用（通过自定义事件） */
  function onDropRequest(e: CustomEvent<import('./lib/types').PointType>) {
    scene?.beginDrop(e.detail);
  }
</script>

<div class="app-grid">
  <TopBar />
  <LeftPanel ondroprequest={onDropRequest} />
  <main class="center">
    <canvas bind:this={canvas}></canvas>
    <ViewHud />
    <div class="hint">
      左键拖动：旋转视角<br />
      右键/Shift+拖动：平移　滚轮：缩放<br />
      从左侧吊点库拖到叶片：放置吊点<br />
      双击叶片：快速添加主吊点<br />
      拖动吊点：重新吸附主梁/蒙皮
    </div>
  </main>
  <RightPanel />
</div>
