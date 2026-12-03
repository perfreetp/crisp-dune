# 像素场景拼搭工坊 · Pixel Scene Studio

> 题目 46911 交付：用**原生 TypeScript + Web Components** 搭建的像素场景拼搭工具，渲染层使用 **ECharts 5（custom series + zrender canvas）**。
> 覆盖完整工作流：左侧色板 + 像素块库 → 中间 ECharts 拼搭画布（灰模构图 / 帧格 / 叠图对比）→ 右侧图层列表与绘制顺序（拖拽排序、同色系合并批处理、粒子参数检查器）→ 应用内验收清单自查 → 导出分层命名资源包（PNG + scene.json + 两份交付文档 + ZIP）。

## 快速开始

```bash
npm install        # 安装 echarts / jszip / vite / typescript
npm run dev        # 开发服务器 http://127.0.0.1:5173
npm run build      # 类型检查外的生产构建（vite build）→ dist/
npm run typecheck  # tsc --noEmit 严格类型检查
npm run preview    # 预览 dist（默认 4173，被占用时自动顺延）
npm run docs       # 由 src/core/docs.ts 重新生成 docs/ 下两份交付文档
npm run validate:sprites   # 校验全部像素图行宽/颜色键
python scripts/harvest_export.py   # 可选：Playwright 自动冒烟/自查/收割 exports/（需 pip install playwright 且有 Chromium）
```

> 评测/自查推荐：`npm run build && npm run preview`，然后用浏览器打开提示的端口。
> 机器上 4173 常被其他任务占用时，本项目预览会自动落到 4174 等端口（vite 配置 `strictPort:false`）。

## 需求对照（验收清单）

| 题目要求 | 实现 |
|---|---|
| 原生 TypeScript + Web Components | 全部 UI 为自定义元素（`ps-app / ps-topbar / ps-left-panel / ps-canvas-stage / ps-layers-panel / ps-timeline / ps-checklist-dialog / ps-export-dialog / ps-toast-host`），无前端框架；`tsc` 严格模式通过 |
| 渲染层用 ECharts | 双 ECharts 实例：主场景图（背景/角色部件/装饰/合并组/ghost，每图层一个 custom series）+ 粒子叠加图（8 粒子层）；像素精灵栅格化到离屏 canvas 以 `image` 图元落屏，关闭 `imageSmoothing` 保证硬边像素 |
| 主美标注像素密度/色板范围 | `src/core/palette.ts`：36 色限定色板（6 同色系家族 + 中性/强调，含 hex/色名/用途占比）；像素密度规格（角色 24 格高、1 格=1 美术像素、导出 @4x、Point 采样）；`docs/色板与图层约定.md` |
| 策划镜头需求 | `CAMERA_SPEC`：480×270 设计视口 / 960×540 引擎分辨率 / 安全区 20 格 / 跟随锚点 (240,238) / 缩放 1–1.5×；画布灰模导览层（三分线、地平线 y=158、安全框、角色站位框）可开关 |
| 左色板+像素块库 / 中画布 / 右图层顺序 | 三栏布局（272 / 自适应 / 336），16:9 画布自适应最大化且像素格等方 |
| 从色板挑像素块拖进画布 | 色板 36 色可拖拽（生成 8×8 明暗边纯色像素块）或单击选中/双击放置；29 个像素块（自然/道具/角色分类、缩略图）支持 HTML5 拖放与点击添加；拖放有对齐幽灵框，画布内可按住拖动已放块 |
| 按灰模比例构图摆位置 | 内置「阿偶的小院」示例场景按灰模分区布局（远景/中景/近景、角色锚点、泥路透视）；灰模导览叠加层 |
| 每个装饰/粒子自动进图层列表 | 每次放入自动创建 `lyr_<decoId>` 图层行；新增粒子层自动入行；初始示例 88 个顶层图层 |
| 拖动调整绘制顺序 | 图层行 HTML5 拖拽（上下插入指示线）+ ▲▼ 按钮 + `window.__PS__.reorderLayer`；顺序写入 `state.order`，ECharts series `z=20000-index` 与面板顺序严格一致 |
| 同色系合并成组减少批次 | 勾选合并 / 一键按家族合并；MergeGroup 把 N 个装饰层收进 1 个 ECharts series（=1 绘制批次），HUD 批次实时下降（压测 1211→14）；组行有「合并组·N 层·1 批次」徽章+家族色条，成员缩进+「已合并」标签+色点，可拆分 |
| 合并后颜色不能串 | 合并仅分组不改像素；合并时为每个成员保存逐像素色值计数审计 `colorAudit`，检查器/自查可调 `verifyGroupColors` 逐值比对；导出 PNG 仍按原字符色值逐像素栅格化 |
| 能看出哪些层被合并 | 合并徽章、家族色条、成员缩进行、色点、组检查器、拆分按钮 |
| 粒子层调密度/扩散 | 选中粒子层出现密度（0–260）、扩散（0–240 格）、速度滑杆；密度实时重建粒子阵列；8 种预设（萤火/余烬/落雪/尘光/落叶/花瓣/夜雨/星屑），运动模型在 `src/core/particles.ts` |
| 同屏最多 1200 装饰 / 8 粒子层 | 常量上限 + 添加上限拦截 Toast + 自查超限验证；「性能压测」一键铺 1200 装饰网格 + 8 粒子层 |
| 帧率流畅 | 双 ECharts 实例分离静态层与每帧粒子层；`animation:false`、DPR 封顶、精灵缓存；无头 Chromium 实测：示例 60 FPS；1200 装饰未合并 44–61 FPS、合并后 53–60 FPS；8 层满密度 2080 粒子 42–50 FPS（共享机器/软件合成环境；桌面 GPU 浏览器通常满帧）。应用内 HUD 与验收报告含实测 |
| 第 37 格左臂跳变复盘 | 40 格时间轴（12fps 播放/ scrub/单格），第 37 格特殊姿势（左臂 dx=-3,dy=-1 前摆压身体）；「第37格复盘」载入错误顺序（左臂在身体之下）+ 自动开「叠上一格」青色洋葱皮；面板/检查器给出修复按钮；把左臂行拖到身体行之上即修复（`fixArmOrder`），自查用 DOM 行位置与 order 双重验证 |
| 验收清单自查 | 顶栏「验收清单」弹窗：14 项自动检查（技术栈/布局/规格/添加/排序/合并/颜色审计/可见性/粒子/上限/性能/37格复现与修复/导出），运行后出报告，可下载 `验收自查报告.md`；最近一次 Playwright 全量收割结果 14/14 全过 |
| 导出分层、命名规范资源 + 拼装说明 | 导出 ZIP：`scene.json`（清单：色板/相机/40格姿势表/图层顺序/实例变换/合并审计/粒子参数）、`layers/char_xiaoou_*_v01.png`（5 部件 @4x）、`layers/bg_village_*_v01.png`（5 背景整板 @4x）、`deco/deco_<block>_<序号>_v01.png`（每实例）、`batches/batch_<family>_*.png`（合并合成图）、`fx/pixel_square.png`、`docs/色板与图层约定.md`、`docs/拼装说明.md`、`README_交付清单.txt` |
| 给主美的色板和图层约定 | `docs/色板与图层约定.md`（仓库内同版）：36 色表、像素密度、家族批次、命名正则、顺序铁律、第37格教训、粒子映射 |
| 给引擎程序的拼装说明 | `docs/拼装说明.md`：导入/Point 采样/PPU、按 scene.json 逆序绘制、合并批次两种接法、40 格姿势表与第37格规则、粒子接入、验收对照 |

## 目录结构

```
src/
  main.ts                  入口：引入样式、注册 ps-app、挂 window.__PS__
  styles.css               全部主题/布局/组件样式
  env.d.ts                 window.__PS__ / __STUDIO__ 类型
  core/
    types.ts               数据模型 + PixelStudioAPI + 验收报告类型
    palette.ts             36 色色板、6 家族元数据、美术规格、相机规格、shade()
    sprites.ts             29 个像素块 + 阿偶 5 部件像素图、栅格化/色板块生成
    frames.ts              40 格姿势表（含第 37 格左臂关键姿态）、上一格
    backgrounds.ts         程序化背景像素操作（天空渐变/星/双层山/丘/草地/泥路）
    particles.ts           确定性粒子系统 + 8 预设配置
    sceneFactory.ts        示例场景 / 第37格故障态 / 1200+8 压测场景 / 颜色审计
    studio.ts              单一状态源 + 动作（增删/排序/合并拆分/粒子/帧/导出/自查）
    renderer.ts           ECharts 双实例渲染栈（SceneRenderer + FxRenderer + CanvasRenderStack）
    exporter.ts            @4x PNG 栅格化、scene.json、文档、JSZip 打包与下载
    docs.ts                两份交付 Markdown 的唯一内容源（应用导出与 docs/ 共用）
    selfcheck.ts           15 项验收自查 + Markdown 报告生成
    dnd.ts                 跨组件拖拽载荷
  components/              9 个 Web Components（见上表）
scripts/
  validate-sprites.mjs     像素图校验（Node 原生 TS 剥离）
  gen-docs.mjs             由 docs.ts 生成 docs/ 两份 md
  smoke.py / errstack.py / layout.py / canvas_probe.py / dom_dump.py / perf_probe.py / zoom_arm.py
                           开发期 Playwright 验证脚本
  harvest_export.py        完整收割：截图→37格流程→UI 自查→下载报告→收割 exports/→ZIP→满负载 FPS
docs/                      交付文档（色板与图层约定、拼装说明、验收自查报告）
exports/                   最近一次 harvest 产出的完整资源包与截图（可直接交引擎）
```

## 自动化 API（评测/脚本驱动）

页面加载后 `window.__PS__` 提供稳定 Promise/同步 API（`src/core/types.ts` 的 `PixelStudioAPI`）：

```js
await window.__PS__.runSelfCheck()          // 跑全部 15 项验收，返回 CheckReport
window.__PS__.loadBugScenario()             // 载入第37格故障复盘
window.__PS__.fixArmOrder()                 // 左臂移到身体之上
await window.__PS__.loadStressScene()       // 1200 装饰 + 8 粒子层 + 合并前后 FPS
window.__PS__.addBlock('tree_oak', 120, 120)
window.__PS__.addColorTile('#3f8f4f')
window.__PS__.addParticleLayer('firefly')
window.__PS__.reorderLayer(id, beforeId)    // beforeId=null 移到最底
window.__PS__.mergeAllSameFamily()
window.__PS__.setParticleDensity(id, 200)
window.__PS__.setParticleSpread(id, 120)
window.__PS__.setFrame(37); window.__PS__.setOverlay(true)
const files = await window.__PS__.buildExportFiles()  // path -> 文本/dataURL
window.__PS__.getState(); window.__PS__.getFps(); window.__PS__.getBatchCount()
```

`window.__STUDIO__` 暴露完整控制器（含 `particleSys`、`renderer` 渲染栈）。

## 第 37 格复盘（内置教学链路）

1. 顶栏「第37格复盘」或时间轴「⚑ 第37格复盘」：载入 `frame=37`、`overlayPrev=true`、错误顺序（`char_xiaoou_left_arm` 排在 `char_xiaoou_body` 之下）。
2. 画面以青色洋葱皮叠加第 36 格；右侧图层顺序与检查器高亮根因。
3. 在右侧列表把「阿偶·左臂」行拖到「阿偶·身体」行上方（或点检查器/弹窗内的一键修复、或调用 `fixArmOrder()`）。
4. `state.order` 与 ECharts series z 立即更新，重叠关系恢复；自查 `bug-frame37-repro / bug-frame37-fix` 用状态 + DOM 行 `compareDocumentPosition` 双重断言。

## 交付物去向

- 给引擎程序：应用内「导出资源包」下载 ZIP；仓库 `exports/` 为 Playwright 收割的同内容包（含 `scene.json` 与全部 PNG/文档）。
- 给主美：`docs/色板与图层约定.md`（应用导出包内 `docs/` 同名）。
- 验收：`docs/验收自查报告.md`（由应用内验收清单运行后下载，含实测 FPS 与逐项结果）；机器可读结果在 `exports/selfcheck-report.json`，完整收割数据在 `exports/harvest-summary.json`。

## 技术注意

- zrender CanvasPainter 构造时会清空 ECharts 挂载根的 `innerHTML`，因此 ECharts 容器必须是专用元素，HTML 覆盖层（导览/选中框/幽灵/Toast 之外的画布内 UI）作为其兄弟节点——本项目已按此结构实现。
- 像素锐利：离屏精灵按 1 字符=1px 栅格化，ECharts image 图元按 16:9 坐标映射放大，并在主画布上下文关闭 `imageSmoothingEnabled`；导出 PNG 用 `fillRect` 硬边 @4x。
- 性能：静态层与每帧粒子层分属两个 ECharts 实例，静态图不参与粒子帧重绘；粒子更新仅增量 `setOption` 对应 series。
