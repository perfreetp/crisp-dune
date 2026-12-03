# 星火工坊 · 场景环境动效工具（Scene Motion Studio）

面向小工作室「主美搭场景 + 动效美术调关键帧」协作流程的网页工具：
**原生 TypeScript + Web Components + Konva**（时间轴与场景预览均由 Konva 渲染），
内置一个已按需求调好的示例工程：夜晚营地、篝火与战旗、**2 秒循环（30fps / 60 帧）**、
火光闪烁与旗帜摆动关键帧、首尾对齐、节奏同锁，并可一键导出
**关键帧说明 JSON（给程序挂状态机）** 与 **动效规范 Markdown（给主美）**。

## 快速开始

```bash
npm install        # 安装 konva / vite / typescript / playwright-core
npm run dev        # 开发服务器，默认 http://127.0.0.1:5173 （端口被占用时自动顺延）
npm run build      # tsc --noEmit 类型检查 + vite 生产构建到 dist/
npm run preview    # 预览生产构建 http://127.0.0.1:4173
npm run dump       # 用默认示例工程重新生成 exports/*.json 与 docs/*.md
npm run smoke      # Playwright + 本机 Chrome 的浏览器冒烟/交互测试（需先启动 dev）
```

> 冒烟测试默认访问 `http://127.0.0.1:5173/`；若 dev 端口顺延，用
> `SMOKE_URL=http://127.0.0.1:5175/ npm run smoke`（PowerShell 下用 `$env:SMOKE_URL=...`）。
> 截图与断言覆盖：组件注册、循环参数、关键帧数据、Konva 画布、滑块逐帧编辑、快捷键、
> 导出 JSON/Markdown、节奏模板、舞台拖拽、时间轴双击加点、BroadcastChannel 双标签页
> 协同发现 / 角色 presence / 状态实时同步，且全程无 pageerror 与 console error。

## 需求与功能对照

| 需求 | 实现 |
| --- | --- |
| 原生 TypeScript + Web Components | 全部 UI 为自定义元素：`<scene-studio-app>`、`<top-bar>`、`<scene-panel>`、`<stage-view>`、`<timeline-editor>`、`<inspector-panel>`、`<export-dialog>`、`<slider-field>`；无任何前端框架 |
| 时间轴用 Konva | `src/components/timeline-view.ts`：Konva 三轨道（火光亮度 / 旗帜幅度 / 旗帜相位）、节拍网格、帧刻度、首尾接缝虚线、播放头；关键帧菱形可拖拽（横改帧、纵改值、整数帧吸附、同帧合并），双击轨道空白加点，选中后 Del 删除 |
| 主美先搭场景、摆火光和旗帜位置、定 2 秒循环 | `src/components/stage-view.ts`：960×540 设计坐标系 Konva 场景（夜空/星月/远山/松林/地面/篝火/战旗）；篝火与旗帜为可拖拽锚点组（带整框命中区），左侧面板可调 X/Y/缩放及光晕半径、火焰尺寸、杆高、旗面宽高、空间波数；循环时长默认 **2.0s**、帧率 30fps（可切 24/60），总帧数自动换算 |
| 美术给火光加闪烁关键帧、逐帧微调亮度幅度 | 火光轨道 14 个预置关键帧；右侧检查器可对选中帧改帧号/幅度（0–100%，步进 1%）、切换线性/平滑插值；时间轴上可逐帧拖出任意幅度；舞台火焰层数、光晕、火星、星闪均由采样曲线 + 循环整数倍高频抖动驱动 |
| 给旗帜加摆动关键帧、调幅度和相位、自然飘摆 | 幅度轨道 9 帧（映射 6–46px 波幅包络）+ 相位轨道 7 帧（0–360° 推进波峰）；旗面为每帧重建的 28 段波形 Path，含褶皱线与跟随波面的星徽，波公式见导出 `runtimeFormulas.flagAmplitude` |
| 两人操作互相影响 | 单一 `StudioStore` 为数据源；角色切换（主美/动效美术）仅改变工作台引导与高亮；**BroadcastChannel** 同浏览器多标签页实时同步全量工程状态 + 角色 presence（顶栏显示在线标签页数，左栏列出对方角色）。主美拖位置 → 动效以锚点为原点自动跟随；美术调幅度 → 中央舞台 60fps 实时预览 |
| 每帧可单独改幅度 | 关键帧可落在任意整数帧；检查器帧步进/数字输入 + 滑块；时间轴拖拽纵轴即幅度；`upsertKeyframe` 同帧更新 |
| 首尾帧幅度对齐保证循环不跳 | `src/core/sampling.ts` 的 `alignSeam` / `seamDelta`：幅度轨道一键取两端均值并补齐端点；相位轨道按圆周角（360°≡0°）判定与闭合；开启「首尾联动」后改端点帧自动镜像另一端；时间轴绿色虚线标注 0 与 N-1 接缝；右侧逐轨道显示 Δ 与对齐按钮 |
| 火光和旗帜节奏匹配、不能一快一慢 | 共享 `rhythm.cyclesPerLoop` 运动时钟（默认 3 周期/2s = 1.5Hz），旗帜载波直接使用该时钟；时间轴蓝色节拍网格三轨道共用；「一键匹配节奏」按同一网格重建三条轨道模板；右侧节拍灯在共享网格上同闪，并显示 Hz / 网格密度 |
| 导出关键帧说明和循环参数给程序挂状态机、调过渡时长 | `src/core/exporter.ts` 生成 `ExportDocument`：meta、loop（duration/fps/totalFrames/seamAligned）、rhythm、scene 锚点、三轨道关键帧表（帧/时间/值/百分比/角度/插值）、运行时采样公式、`stateMachine`（BOOT/ENV_LOOP/FIRE_BURST/FLAG_GUST/PAUSED 及 6 条过渡的时长 120–700ms、缓动与混合原则）、给程序与主美的交接清单；弹窗支持复制、下载 JSON |
| 给主美一份动效规范 | 同模块生成《场景环境动效规范》Markdown：概览/场景布局/逐轨道关键帧表/节奏约定/首尾对齐/状态机过渡表/采样伪代码/协作流程与验收清单；弹窗内为渲染预览，可复制或下载 `.md`；仓库内已附生成好的 `docs/animation-spec.md` 与 `exports/scene-motion-keyframes.json` |

## 目录结构

```
index.html                     入口（挂载 <scene-studio-app>）
src/
  main.ts                      注册全部 Web Components，引入全局样式
  styles/main.css              设计令牌与全部布局/控件/弹窗样式
  core/
    types.ts                   数据模型、默认常量、工具函数
    default-project.ts         预置示例工程（主美场景 + 美术已调关键帧）
    sampling.ts               关键帧采样（线性/Catmull-Rom、循环 wrap、首尾对齐）
    store.ts                   单例 Store：订阅、历史栈、localStorage、播放引擎、BroadcastChannel 协同
    actions.ts                 语义化领域操作（增删改帧、对齐、节奏模板、场景/循环/节奏编辑）
    exporter.ts                JSON 导出文档 + 动效规范 Markdown + 下载
  ui/
    controls.ts                 <slider-field> Web Component
    markdown.ts                弹窗内轻量 Markdown 渲染器
    toast.ts                   全局 Toast
  components/
    app-shell.ts               外壳布局 + 全局快捷键（空格/方向键/Del/Ctrl+Z）
    top-bar.ts                 品牌、工程名、协同状态、撤销重做、导出
    scene-panel.ts             左栏：角色、协同名单、场景大纲、场景属性、制作流程
    stage-view.ts              中央 Konva 场景预览与实时动效渲染、对象拖拽
    timeline-view.ts           底部 Konva 时间轴
    inspector-panel.ts         右栏：播放、关键帧逐帧编辑、循环、节奏、首尾对齐、导出入口
    export-dialog.ts           导出弹窗（JSON / 渲染后 Markdown，复制与下载）
scripts/
  dump-deliverables.ts         生成 exports/ 与 docs/ 交付物（npm run dump）
  smoke.mjs                    Playwright 冒烟与交互测试（npm run smoke）
  debug-*.mjs                  布局 / 协同排查脚本（开发用）
exports/scene-motion-keyframes.json   示例工程导出的关键帧说明（程序交接样例）
docs/animation-spec.md               示例工程的动效规范（主美交接样例）
```

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停（焦点在按钮或输入框时不拦截） |
| `←` / `→` | 逐帧后退 / 前进 1 帧（`Shift` + 方向键 = 10 帧） |
| `Home` / `End` | 回到首帧 / 末帧 |
| `Delete` / `Backspace` | 删除当前选中的关键帧 |
| `Ctrl+Z` / `Ctrl+Shift+Z`（或 `Ctrl+Y`） | 撤销 / 重做 |

## 协同使用方式

1. 一个标签页打开工具，左栏选择「🎨 主美」，负责拖场景、定循环；
2. 同一浏览器再开一个标签页（或同一台机器另一窗口），选择「✨ 动效美术」；
3. 两个标签页通过 `BroadcastChannel('scene-motion-studio:collab:v1')` 互通：
   上线 presence（角色/昵称/心跳，6s 超时剔除）、`hello` 入网时新端请求全量状态、
   编辑后节流广播全量工程；顶栏与左栏实时显示在线端数与对方角色。
4. 工程同时自动保存到 `localStorage`，刷新不丢失；「重置为示例工程」为两段式确认。

> 说明：BroadcastChannel 按浏览器上下文（用户配置/分区）隔离，这与真实「同一浏览器
> 两个标签页」的协作场景一致；跨浏览器/跨机器的多人协同需要再接后端 WebSocket，
> `Store` 的消息边界已预留，替换 `setupChannel/post/handleMessage` 即可。

## 程序接入要点（摘自导出 JSON 的 stateMachine）

- 常态 `ENV_LOOP` 播放 2s/60 帧循环曲线；事件状态用**权重混合**过渡而非替换时间轴。
- 建议过渡：BOOT→ENV_LOOP 400ms easeOutCubic；ENV_LOOP→FIRE_BURST 180ms easeOutQuad、
  回落 450ms easeInOutCubic；ENV_LOOP→FLAG_GUST 250ms、回落 700ms。
- 运行时每帧按 `frame = t * fps`（浮点，对 60 取模）调用与 `sampling.ts` 等价的采样；
  相位角度转弧度；不要加入破坏循环周期性的随机量，高频抖动须用循环整数倍频率。

## 技术备注

- Konva 版本 10，随 Vite 打包（产物 JS ≈ 290KB / gzip ≈ 92KB）；生产构建 `base: './'`，
  可直接把 `dist/` 放到任意静态目录或子路径下由静态服务器托管（ES Module 需 http(s) 访问，
  不建议 file:// 直接打开）。
- 所有高频渲染（舞台 60fps、时间轴播放头）直接操作 Konva 节点，不走 DOM 重渲染；
  面板仅在状态/选择变化时同步。
