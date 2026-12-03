# 产线布局比选 · 分层叠加视图

面向产线布局方案比选的分层叠加可视化工具。技术栈 **SolidJS + PixiJS v8 + pixi-viewport v7 + TypeScript + Vite**。

## 运行

```bash
npm install
npm run dev        # 开发服务器 http://127.0.0.1:5173
npm run build      # 生产构建到 dist/
npm run preview    # 生产预览 http://127.0.0.1:4173
npm run typecheck  # 类型检查
```

## 功能点与实现对照

| # | 需求 | 实现 |
|---|------|------|
| 1 | 多台机械臂与周边设备按方案叠到同一视图，各层对齐安装基准 | 两套方案共用同一世界坐标（mm）与安装基准 O（`src/data/layouts.ts`）；所有图层挂在同一个 `world` 容器下，基准十字/箭头/标签独立成层 |
| 2 | 每台机械臂可达域包络单独成层，开关隐显 | 每台机器人一个独立 `env:<Rid>` 图层（环带填充 + 外/内边界 + 朝向轴），右侧图层行与画布标签均可开关 |
| 3 | 周边设备与工装轮廓单独成层，与可达域叠看干涉 | 设备填充层位于包络之下、设备轮廓层位于包络之上；矩形/圆/多边形（含虚线围栏）统一由 `equipmentPolygon` 生成 |
| 4 | 平移缩放各层同步、不错位 | 一个 `Viewport` 相机驱动整个 `world`（网格/基准/设备/包络/干涉/本体），无多画布拼接；另提供并排两面板的视角联动 |
| 5 | 两套方案并排比选，切换时层结构整体换掉 | 默认左右并排（方案 A 直线贯通 / B 双列错列）；「单方案切换检视」模式下 A/B 页签调用 `LayoutScene.loadScheme()` 销毁并重建全部图层与标签 |
| 6 | 点某台机械臂只看它的可达域，其余层压暗但仍对位 | 点击画布机械臂（`viewport.on('clicked')` + 臂杆/底座距离拾取）、侧栏行或 ◎ 按钮均可聚焦；聚焦时目标包络/本体/所属干涉全亮，其余层 `alpha` 压暗（网格/基准保留），相机与坐标不变 |
| 7 | 重叠处底色标干涉区，层多时标色仍可分 | `clipPolygon`（Sutherland–Hodgman，96 段圆盘近似）求「可达圆盘 ∩ 设备轮廓」真实交集多边形；红色半透底 + 45° 斜线纹理 + 亮描边，结构件（围栏/控制柜）加警示三角；机器人图层各用独立色相（青/紫/绿/琥珀） |
| 8 | 每层挂型号和底座高度，改高度包络即时重画 | 画布标签含型号、底座高度 −/＋ 步进、实时外半径 R；侧栏每行有完整型号、高度滑块 + 数字输入；高度经 `reachEnvelope()`（臂展与肩—工件平面高差勾股投影）即时重算环半径与全部干涉区 |
| 9 | 缩到整线清晰、拉近单台不糊 | 全部矢量绘制（WebGL 抗锯齿 + DPR≤2）；描边宽度按 `1/scale` 每帧补偿为恒定屏幕像素；HTML 标签恒定字号并按缩放密度折叠/展开 |

## 界面与自动化接口

- 右侧「图层控制」：方案比选统计、网格/基准/设备/干涉总开关、每机包络开关、干涉过滤（全部 / 仅结构）、高度编辑、干涉清单（点击联动聚焦）。
- 画布：滚轮缩放（光标中心）、拖拽平移、双指捏合、减速惯性、缩放范围限制；右下角 ＋/－/适应整线；HUD 显示缩放与光标世界坐标。
- 全局调试/验收口：`window.__lineLayout`
  - `getState()` / `getSchemes()` / `getInterferences(schemeId?)`
  - `setMode('compare'|'single')`、`setActiveScheme('A'|'B')`
  - `toggleLayer(sid, key)`、`setHeight(sid, robotId, mm)`、`focus(sid, robotId|null)`
  - `setInterferenceFilter(sid,'all'|'structure')`、`fit(panelId?)`、`getCameras()`
- 关键元素均带 `data-testid`（如 `env-toggle-A-R1`、`height-slider-B-R2`、`focus-btn-A-R2`、`mode-compare`、`tab-B`、`stage-left/main/right`）。

## 目录

```
src/
  types.ts                 领域类型
  data/layouts.ts          方案 A/B 数据（机队模板 + 设备工装 + 基准 + 包围盒）
  lib/geometry.ts          可达域模型、多边形变换/裁剪、干涉求交、线段裁剪
  lib/analysis.ts          方案干涉分析与统计
  state.ts                 Solid store、动作、场景注册表、window.__lineLayout
  pixi/LayoutScene.ts      Pixi Application + pixi-viewport 场景控制器（绘制/拾取/标签/相机）
  components/ScenePanel.tsx   单块画布面板（画布 + HTML 标签层 + HUD + 缩放控件）
  components/LayerPanel.tsx   右侧图层控制 / 高度编辑 / 干涉清单 / 比选统计 / 图例
  App.tsx                  顶栏、并排/单方案布局、状态栏
  main.tsx / styles.css
```
