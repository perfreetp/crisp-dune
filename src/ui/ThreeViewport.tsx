// 3D 视口:Solid 与命令式 SceneController 的生命周期桥接。
import { createEffect, onCleanup, onMount } from 'solid-js';
import { SceneController } from '@/three/SceneController';
import { appStore, reflowResult } from '@/state/store';
import { actions } from '@/state/actions';

interface Props {
  onReady: (capture: () => string) => void;
}

export default function ThreeViewport(props: Props) {
  let container: HTMLDivElement | undefined;
  let controller: SceneController | undefined;

  onMount(() => {
    if (!container) return;
    controller = new SceneController(container, (stallId) => actions.selectStall(stallId));
    props.onReady(() => controller?.capturePNG() ?? '');
  });

  // project / selection 任一变化都重入;sync 与 setSelection 均幂等。
  createEffect(() => {
    controller?.sync(appStore.project, reflowResult());
    controller?.setSelection(appStore.selection);
  });

  onCleanup(() => controller?.dispose());

  return (
    <div class="viewport" ref={container}>
      <div class="viewport-hint">左键旋转 · 右键平移 · 滚轮缩放 · 点击摊位选中</div>
    </div>
  );
}
