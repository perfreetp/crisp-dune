// 应用外壳:工具条 + 三栏(左列表 / 中 3D / 右属性) + 通道状态条。
import { createSignal } from 'solid-js';
import Toolbar from './Toolbar';
import LeftSidebar from './LeftSidebar';
import ThreeViewport from './ThreeViewport';
import RightPanel from './RightPanel';
import AisleStatusBar from './AisleStatusBar';

export default function App() {
  // 由 ThreeViewport onMount 注册 PNG 捕获函数,工具条按钮调用。
  const [capturePng, setCapturePng] = createSignal<(() => string) | null>(null);

  return (
    <div class="app">
      <Toolbar capturePng={capturePng()} />
      <div class="main">
        <LeftSidebar />
        <ThreeViewport onReady={(capture) => setCapturePng(() => capture)} />
        <RightPanel />
      </div>
      <AisleStatusBar />
    </div>
  );
}
