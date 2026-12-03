# 钱币分层做锈系统

在钱币正/背面展开图上，按坑口分层铺锈的浏览器端工具。原生 TypeScript + Web Components + Fabric.js v6，无前端框架。

## 功能与需求对照

| # | 需求 | 实现 |
|---|------|------|
| 1 | 导入正背面展开图，按直径/穿径对齐地章与穿郭 | `util/geometry.ts` 构造圆形+旋转方孔几何，导入时按图幅 92%/22% 自动对齐，面板可微调直径、穿径、圆心、旋转、外郭/穿郭宽，画布叠加青/橙参考线 |
| 2 | 底层贴骨绿锈：遮罩刷范围，厚度控颜色深浅与颗粒密度 | `store.paintStroke` 写灰度遮罩；`renderer.renderBrushLayer` 以分形噪声生成颗粒，厚度同时驱动明暗与颗粒密度 |
| 3 | 中层浮土锈：叠在绿锈上，遮罩边缘羽化，土锈自字口根部外漫 | 独立遮罩层，`feather` 滑块做高斯羽化，默认柔光混合，叠压顺序固定 绿→土→朱砂 |
| 4 | 朱砂斑独立层：点选落斑，调大小/透明度，边缘散点 | `addSpot` + `renderCinnabar`：径向渐变柔边主斑 + 可播种散点环，选择工具拖动、双击删除 |
| 5 | 每层单独隐藏、切换混合模式 | 每层面板含显示开关与 7 种混合模式（正常/正片叠底/叠加/柔光/颜色加深/滤色/变暗） |
| 6 | 坑口预设载入同坑标准器方案，再微调 | `util/presets.ts` 内置宝鸡/临汾/陇右/江南四套坑口，预设只改色彩与参数、不清遮罩 |
| 7 | 字口/穿郭边缘锈收住，碰边界自动减淡 | `boundaryGuard`：方孔内与钱体外硬性归零，穿郭/外郭带宽内 smoothstep 衰减；收束图写入 **alpha** 通道，以 `destination-in` 裁剪遮罩 |
| 8 | 厚度灰度视图 | 工具栏开关；`renderThickness` 输出三层加权叠加的灰度图，并在侧栏给出每层覆盖率/均厚/峰值 |
| 9 | 导出分层示意图与带锈正背面图，附遮罩范围与厚度说明 | `render/exporter.ts` 打包 zip：`final/` 成品图、`layers/` 六宫格示意图、`masks/` 每层遮罩+锈层+厚度图、`README.md` 参数与统计 |

另含：撤销/重做（20 步）、滚轮以指针为锚点缩放、快捷键（B 笔刷 / E 橡皮 / S 选择 / C 朱砂 / 1·2 切面 / Ctrl+Z·Y）。

## 目录结构

```
src/
  types.ts              领域类型与混合模式枚举
  store.ts              全局状态仓库（EventTarget 订阅、遮罩绘制、朱砂、撤销重做）
  util/
    canvas.ts           画布/噪声/颜色/下载工具
    geometry.ts         钱币几何、矩形 SDF、边界收束、参考线
    presets.ts          坑口预设
  render/
    renderer.ts         锈层颗粒渲染、厚度灰度、统计、全分辨率缓存
    editor-canvas.ts    Fabric.js 画布、自定义对象、笔刷/朱砂交互、缩放
    exporter.ts         zip 导出
  ui/                   Web Components（外壳、工具条、各控制面板、滑块）
tests/
  smoke.mjs             Playwright 端到端冒烟（导入→绘制→预设→厚度视图→导出）
  geometry-browser.mjs  几何收束 11 项断言（经 Vite 在浏览器跑 TS）
  pixel-check.mjs       导出 PNG 像素核查（孔内 alpha=0、锈色不发黑）
```

## 使用

```bash
npm install
npm run dev        # 开发服务器
npm run build      # tsc 类型检查 + 生产构建到 dist/
npm run preview    # 预览构建产物
```

测试需先启动 dev server（默认脚本指向 http://localhost:5199）：

```bash
npx vite --port 5199
node tests/geometry-browser.mjs
node tests/smoke.mjs
node tests/pixel-check.mjs   # 需先跑过 smoke 生成 export-check.zip 并解压到 tests/zipcheck
```

## 关键实现说明

- **边界收束为什么写 alpha 通道**：遮罩裁剪用 `globalCompositeOperation='destination-in'`，该模式只读取源图像的 alpha；若因子只写在 RGB，收束不会生效。
- **遮罩与渲染分离**：笔刷只改灰度遮罩（可模糊羽化、可撤销、可独立导出），颜色/颗粒/厚度全部在渲染层由遮罩实时生成，调参不需要重画。
- **渲染缓存**：`RenderEngine` 按 `store.revision` 缓存全分辨率层，拖动画布时只做一次 drawImage，参数变动才重算。
- **Web Components 外壳只挂载一次**：面切换走局部 class 更新，避免重建 Fabric 实例；面板组件随 store 订阅各自重渲染。
