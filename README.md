# 钱体图录多视图排版台

面向钱币图录出版的**三维钱体多视图版式排版工具**。原生 TypeScript + Web Components 实现，
矢量版面由 **Paper.js** 绘制，文字测量与转曲由 **opentype.js** 完成，字体随包内置
（Noto Serif SC TTF），无外部服务、无网络依赖。

## 功能与需求对照

| 需求 | 实现 |
| --- | --- |
| 打开先导入正/背/侧视渲染图 | 侧栏四宫格点击或拖放导入（`side-panel`），另有「载入样例钱」程序化演示数据 |
| 每张图自动带出卡尺/秤读数 | 随图 `sidecar.json` 导入 diameter/hole/thickness（mm 一位）、weight（g 两位）；也可手工录入 |
| 图录三栏版式，正背并排、侧视与字口特写在右 | `lib/layout.ts` 的 A4 三栏槽位（左正面、中背面、右侧视+特写） |
| 拖图片尺寸线跟着走 | Paper `Tool` 拖拽改 `slotOffset`，槽位整体重建，直径/穿径/厚度线同步重算 |
| 直径线跨过外圆 | 像素分析 Kåsa 圆拟合（`lib/detect.ts`），直径线端点取拟合圆两侧 |
| 穿径线卡方孔内壁 | 内区暗部聚类求方孔包围盒，穿径线端点取孔内壁 |
| 厚度线在侧视图 | 竖线置于侧视图**右外侧**并带水平延长线（不压图，过校验） |
| 游标卡尺读数、毫米一位小数 | `fmtMM` 统一一位小数；重量 `fmtG` 两位 |
| 品相注记下拉（锈色分级/字口完整度） | 锈色 7 级、字口 5 级下拉 + 自由备注 |
| 注记框自动避让尺寸线、碰边换行 | `placeAnnotation` 四方位候选 + 重叠面积最小回退，`wrapText` CJK 逐字折行 |
| 拓片/照片对不上时叠合对齐 | `overlay-dialog`：半透明底图、拖动/微调对齐、透明度、锁住位置（锁定后版面禁拖） |
| 字口特写放大看地章/穿郭坡面 + 比例尺 | `detail-loupe`：1–8× 缩放、平移、滚轮；比例尺按正面外圆+直径反推 mm/px |
| A4 竖版、页眉留藏品编号与坑口 | 595.28×841.89pt 页面，页眉双行 + 通栏规格表 |
| 导出前检查线不压字口、注记不重叠 | `lib/validation.ts`：错误阻断导出，警告提示复核 |
| 交出版方做图录排版 | 导出**文字转曲 SVG**（opentype 轮廓 path，栅格 dataURL 内嵌，附 A4/300dpi 元信息） |

## 工程结构

```
src/
  types.ts                 数据模型（记录、视图、测量、注记、叠合、校验）
  lib/
    geometry.ts            纯几何：圆拟合、线段/矩形相交、CJK 折行
    detect.ts              Canvas 像素分析：背景分割→外圆拟合→方孔聚类
    layout.ts              A4 版式、槽位、尺寸线、注记避让、规格表
    font-service.ts        opentype 加载/测量/转曲，未就绪时 canvas 降级
    plate-view.ts          Paper.js 渲染器（拖拽、叠合、比例尺、尺寸线）
    validation.ts          出片前校验（纯函数）
    export.ts              文字转曲 SVG 导出
  components/              Web Components（侧栏、画布、四类弹窗、外壳）
  state/store.ts           订阅式存储 + localStorage 持久化 + 项目 JSON 存取
tools/sample-generator.ts  程序化样例钱渲染图
tests/                     19 项单测（node:test）+ 两组 Playwright 端到端
```

## 使用

```bash
npm install
npm run dev        # 本地开发，自动开浏览器
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 预览构建产物
npm test           # 纯函数单元测试
npm run test:e2e   # 构建后跑无头浏览器端到端（需本机 Chromium）
```

### 典型工作流

1. 「＋ 新建一枚钱」，填藏品编号、坑口（写入页眉）。
2. 向四个视图格拖入渲染图；正/背面自动拟合外圆与方孔，识别不准时双击图框做几何微调。
3. 录入或随 sidecar 导入卡尺/秤读数；尺寸线与规格表自动生成。
4. 拖图调整版面，尺寸线、注记实时跟随；注记框自动避让并在页边折行。
5. 拓片与照片对不齐时打开「拓片叠合」，半透明挪动对齐后锁定。
6. 「字口放大镜」核对地章与穿郭坡面，比例尺随缩放变化。
7. 「校验并导出 A4」：错误必须清零，导出文字转曲 SVG 交付出版方。

### sidecar.json 格式

```json
{ "diameter": 24.6, "hole": 8.1, "thickness": 1.4, "weight": 3.86 }
```

## 设计约束与说明

- **同 DPI 渲染假设**：比例尺的 mm/像素由「正面拟合外圆像素直径 ÷ 卡尺直径」反推，
  要求各视图为同一渲染分辨率；侧视/特写分辨率不同时需在放大镜中人工复核。
- **字体体积**：Noto Serif SC 全字库两个 TTF 各约 14.8MB，作为独立资源按需加载，
  不进主包；导出时文字全部转曲，出版方无需安装字体。
- **持久化**：编辑自动存 localStorage；「存项目/读项目」导出包含图像 dataURL 的完整 JSON。
- 所有几何与校验逻辑为无 DOM 依赖的纯函数，单元测试可直接覆盖。
