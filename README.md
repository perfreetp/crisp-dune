# 果园地块测产协作台

一个覆盖 **地块建档 → 地图圈选切分 → 测产单生成下发 → 农户手机逐点位填报拍照 → 主管复核（偏差超 15% 退回）** 完整闭环的本地协作应用。

- **前端**：React 18 + TypeScript(TSX) + TanStack Query v5 + React Router v6 + @tanstack/react-virtual + Vite 7
- **后端**：Node.js 内置 `http` + 内置 `node:sqlite`（Node ≥ 22.5，本仓库在 Node 26 验证；**零原生依赖、零外部服务**）
- **数据**：SQLite 文件 + 本地文件照片；首次启动自动播种 3 个地块 / 62 个采样分区 / 62 张测产单 / 332 张模拟采样照片，覆盖草稿、已下发、待复核、通过、退回全部状态与 ±15% 偏差场景

## 快速开始

```bash
# 1. 安装依赖（仅前端构建依赖；后端只用 Node 内置模块）
npm install

# 2. 构建前端到 web/dist（同时生成 bundle-stats.json 供性能面板使用）
npm run build

# 3. 启动服务：单端口同时提供 /api 与构建产物（首次启动自动建库播种）
npm start
# 打开 http://127.0.0.1:8787/
```

开发模式（Vite 5173 + API 8787，自动代理 `/api`、`/uploads`）：

```bash
npm run dev
# 打开 http://127.0.0.1:5173/ （若 5173 被占用 Vite 会自动顺延端口，以日志为准）
```

> 端口被占用时后端会自动顺延 8787→8788…；也可用 `PORT=9000 npm start` 指定。
> 开发模式下若改了 API 端口，同时设置 `PORT` 与 `ORCHARD_API_PORT`（Vite 代理目标）。

重置演示数据（删除 SQLite 与种子照片并重启播种）：

```bash
npm run seed:reset
```

## 角色与推荐演示动线

顶栏右侧「当前身份」切换器可在三个演示角色间切换，所有状态变更都会以当前身份写入操作人与时间：

| 角色 | 账号 | 动线 |
| --- | --- | --- |
| 技术员 林晓 | `u-tech-01` | 概览页「新建地块」→ 分区编辑页「手动圈选分区 / 重圈地块边界 / 自动切分」→ 右侧标注品种、树龄、亩数、基准挂果数、采样株数与点位数 → 测产单页「下发」并选择农户 |
| 农户（周大山/李秀兰/王德福） | `u-farmer-01/02/03` | 打开测产单上的「手机填报」链接（或直接访问 `/m/<orderId>`），窄屏页面逐点位填挂果数、调起相机/相册拍照（Canvas 压缩上传）→ 提交 |
| 主管 陈砚 | `u-sup-01` | 复核台查看分区汇总、偏差与证据照片；`|偏差| > 15%` 红色预警，「退回并填写原因」（原因必填）；通过则结案 |

种子数据里可直接体验：东岭脐橙园（`plot-001`，48 分区，用于虚拟滚动演示）有 **11 张待复核单，其中 5 张偏差超过 15%**（如 `ord-0003` +23.5%、`ord-0032` −23%）；另有 3 张已退回单带有真实退回原因。

手机窄屏页示例：`http://127.0.0.1:8787/m/ord-0002`（已下发待填报，14 个点位）、`/m/ord-0003`（已提交只读，含 16 张照片与偏差汇总）。

## 四个懒加载模块与路由

| 路由 | 模块 chunk | 说明 |
| --- | --- | --- |
| `/` | `Overview-*.js`（约 8.8 KB / gzip 3.0 KB） | 地块概览：指标、协作闭环管线、地块卡片、懒加载缩略图、新建地块 |
| `/plots/:plotId/zones` | `ZoneEditor-*.js`（约 19.7 KB / gzip 6.8 KB） | 分区编辑：SVG 地图圈地块/圈分区/网格自动切分、顶点拖拽、属性与测产规格标注、>40 条虚拟滚动 + 每页 20 条分页列表 |
| `/orders`、`/orders/:id`、`/m/:orderId` | `Orders-*.js`（约 25.1 KB / gzip 7.7 KB） | 测产单列表筛选、详情（偏差仪表/点位照片/状态流水）、农户手机填报页 |
| `/review` | `Review-*.js`（约 11.5 KB / gzip 3.9 KB） | 主管复核：KPI、分区汇总、照片证据条、点位明细、通过/退回（原因必填）、历史 |

首屏只加载入口 + 框架 vendor + 概览 chunk，路由级 `React.lazy` + `Suspense` 骨架屏；其余三个模块在进入对应路由时才下载。

## 性能面板（右下角「性能」按钮）

- **每页打包体积**：读取构建插件产出的 `/bundle-stats.json`，列出四个路由模块与 vendor 的原始/gzip 体积及「首屏 / 路由懒加载」标记，并给出拆包后首屏 JS 与「优化前全量」的对比百分比。
- **首屏 FCP**：通过 Performance Paint Timing 采集 `first-contentful-paint` 与 JS 传输字节，按配置模式存入 localStorage（最多 24 次），分别给出优化后/优化前平均值与差值。
- **优化前后配置切换**：分段开关写入 `localStorage('orchard-perf-mode')` 并刷新，两种配置下真实切换运行策略：
  - **优化后（默认）**：路由懒加载 + 骨架屏、`IntersectionObserver` + 原生 `loading="lazy"` 图片、分区虚拟滚动（`@tanstack/react-virtual`）、每页 20 条分页无限加载；
  - **优化前**：启动即预载全部四个路由块（模拟未拆包）、图片即时 `eager` 加载、分区单页拉取 200 条全量渲染、无虚拟滚动。
  - 建议两种配置各刷新 2–3 次后查看 FCP 均值对比。
- 性能面板在 `/m/*` 手机填报页自动隐藏，避免遮挡提交栏。

## 关键工程实现

- **统一请求封装** `web/src/lib/api.ts`：统一 `/api` 前缀、JSON、`X-Operator-Id` 身份头、`Idempotency-Key`；网络错误 / 408 / 429 / 5xx 自动重试 **2 次**（300ms、900ms + 抖动退避），4xx 业务错误不重试；重试耗尽触发全局离线横幅与 Toast 提示，并监听浏览器 `online/offline`。TanStack Query 设 `retry: 0`，重试职责统一在封装层。
- **提交幂等**：农户每次填报会话生成一个 UUID 作为幂等键（失败重试复用同一键）；服务端 `submissions` 表以幂等键为主键，重复请求直接返回首次结果（`duplicate: true`），不重复写点位/流水；冒烟测试验证「同键两次提交只落 4（N）条点位、1 条提交流水」。
- **状态审计**：`status_events` 记录每次 `create_order / dispatch / submit / review_approve / review_reject` 的动作、前后状态、操作人 id/姓名/角色、备注与时间；详情页与复核页用时间线展示。
- **偏差模型**：`偏差% =（实测平均每点位挂果数 − 分区基准单点挂果数）/ 基准 × 100`，基准随分区品种/树龄设定；`|偏差| > 15%` 前后端均有红色预警，退回原因服务端强制非空。
- **图片懒加载**：地块缩略图由后端按地块多边形实时生成 SVG（`/api/plots/:id/thumbnail.svg`）；种子照片为确定性生成的 SVG 取证图；真实拍照经 Canvas 缩放到最长边 1100px、JPEG 0.72 质量后以 dataURL 提交，服务端解码落盘 `server/uploads/photos/<orderId>/`。
- **虚拟滚动 + 分页**：东岭园 48 分区，列表用 `useInfiniteQuery` 每页 20 条；`total > 40` 且优化模式下启用 `useVirtualizer`（实测仅挂载视口+overscan 的约 13 行 DOM），滚动近底自动拉下一页，也可点「加载下一页」。

## HTTP 接口一览（均为 JSON，`/api` 前缀）

```
GET  /api/health                     健康检查
GET  /api/operators                  角色与操作人
GET  /api/stats/overview             首页/管线统计
GET  /api/plots                      地块列表（含分区数、各状态单数、超限数、缩略图 URL）
POST /api/plots                      新建地块
GET  /api/plots/:id                  地块详情
PATCH /api/plots/:id                 更新地块边界/建档信息
GET  /api/plots/:id/thumbnail.svg    地块缩略图 SVG
GET  /api/plots/:id/map              地图全量几何（地块+全部分区）
GET  /api/plots/:id/zones?page=1&pageSize=20&q=      分区分页（默认每页 20）
POST /api/plots/:id/zones            圈定分区并自动生成测产单
POST /api/plots/:id/auto-split       网格自动切分（cols/rows）
PATCH /api/zones/:id                 更新分区标注（草稿单同步规格）
GET  /api/orders?status=&plotId=&q=   测产单列表（联表地块/分区）
GET  /api/orders/:id                单据详情（含点位、流水、地块分区）
POST /api/orders/:id/dispatch        下发 { farmerId }
POST /api/orders/:id/submit          农户提交（头 Idempotency-Key，body.points[]）
POST /api/orders/:id/review          复核 { decision: approved|rejected, reason }
```

静态资源：`/uploads/*` 为照片文件；非 API 的 GET 路径回退 `web/dist/index.html`（SPA 路由）。

## 自动化校验

```bash
npm run smoke   # 隔离临时库启动服务，33 项断言：种子统计、分页、建区、下发、
                # 幂等重复提交、409/400 校验、退回原因、重提→通过全链路、SVG/SPA
npm run cdp     # 可选：用本机 Chrome/Edge + CDP 驱动真实浏览器，20 项交互断言：
                # 身份切换→退回（原因/操作人落库）、手机页填表+14 张照片注入上传→
                # 提交成功→后端 14 点位与 jpg 落盘、流水操作人正确
```

最近一次验证结果：`smoke` 33/33 通过；`cdp` 20/20 通过；无头 Chrome 对全部 5 条路由渲染无控制台错误；`npm run build` 成功并产出分包统计。

## 目录结构

```
server/
  index.js      HTTP 路由、统一 JSON、幂等提交、复核流转、静态托管/SPA
  db.js         node:sqlite 建表、连接、确定性种子数据（62 分区/62 单/332 照片）
  svg.js        种子采样照片与地块缩略图 SVG 生成
  util.js       时间/ID/确定性随机
  reset.js      清库并重启播种
scripts/
  dev.mjs       并行启动 API 与 Vite
  smoke-test.mjs  API 端到端冒烟（隔离库，端口 8799）
  cdp-smoke.mjs  浏览器 CDP 交互校验（端口 9223，目标 8791，可用 CDP_BASE 覆盖）
web/
  vite.config.ts        分包 manualChunks、bundle-stats 插件、dev 代理
  index.html
  src/
    main.tsx App.tsx                QueryClient / Router / 四懒加载路由
    styles.css                       设计系统（桌面 + 480px 手机窄屏）
    lib/      api(重试/幂等) identity network toast perf format geo image types
    components/ Layout MapView LazyImage Skeleton StatusBadge Timeline PerfPanel Lightbox
    pages/    Overview.tsx ZoneEditor.tsx Orders.tsx(列表/详情/手机填报) Review.tsx
```

## 环境变量

| 变量 | 作用 | 默认 |
| --- | --- | --- |
| `PORT` | API/静态服务端口（占用时自动顺延） | `8787` |
| `ORCHARD_DATA_DIR` | SQLite 数据目录（冒烟测试用隔离目录） | `server/data` |
| `ORCHARD_UPLOAD_DIR` | 上传/种子照片目录 | `server/uploads` |
| `ORCHARD_API_PORT` | Vite dev 代理目标端口 | `8787` |
| `CDP_BASE` | `npm run cdp` 访问的服务地址 | `http://127.0.0.1:8791` |
