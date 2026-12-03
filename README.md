# 味研工坊 · 食品配方研发试制交付系统

面向**食品配方研发机构**与**客户品控部门**的配方试制交付全流程系统：

```
研发员建配方单（原料配比 + 工艺参数）
   → 提交品控审核
   → 品控通过 / 退回（退回必须填写原因，记录时间与审核人）
   → 通过后自动生成交付单
   → 客户在只读确认页核对质量指标并确认（内部配方比例脱敏隐藏）
   → 交付单保留完整状态变更轨迹
```

技术栈：**Vue 3（`<script setup>`）+ Pinia + Vue Router 4 + Vite 6**；**Node.js + Express + 内置 `node:sqlite`** 本地模拟接口（无需原生编译、无需外部数据库）。

## 快速开始

环境要求：Node.js ≥ 22.5（开发机实测 Node v26），npm。

```bash
# 1. 安装前后端依赖
npm run install:all

# 2. 一键开发（同时启动 API :3001 与 Vite :5173，/api 已代理）
npm run dev
#   打开 http://127.0.0.1:5173

# 或：生产模式（构建前端 + 生成体积分析 + 由 Express 托管 dist）
npm run build
npm start
#   打开 http://127.0.0.1:3001
```

首次启动 API 会自动建库并播种演示数据（6 个用户 / 46 种原料 / **240 张配方单** / **111 张交付单**，含完整状态轨迹）。
如需重置：`npm run seed -- --force`（在 `server` 目录执行 `node src/seed.js --force`）。

> 端口被占用时：API 用 `PORT=3002 npm start`；Vite 端口在 `web/vite.config.js` 修改。

## 演示身份切换

顶栏右上角可切换 6 个预置身份（三种角色），权限、菜单与数据视图随之变化：

| 角色 | 身份 | 可见能力 |
| --- | --- | --- |
| 研发员 | 林砚（u-rd-01）/ 苏禾（u-rd-02） | 新建/编辑配方、填写配比与工艺、提交审核、查看交付单 |
| 品控 | 沈知微（u-qc-01）/ 陆衡（u-qc-02） | 审核队列（待审/已处理分页）、通过或退回（原因必填） |
| 客户 | 顾澜·青禾茶饮（u-cust-01）/ 周启明·麦香烘焙（u-cust-02） | 仅看本客户交付单；确认页只读，**配比/工艺服务端脱敏** |

建议演示链路：用**林砚**在「配方库 → 新建配方单」填写 4 行配比（一键归一到 100%）与工序 → 保存并提交；
切换**沈知微**在「品控审核」先试不填原因（前端+服务端双重拦截）→ 填写退回原因提交；
切回**林砚**在配方详情看到红色退回横幅（原因/人/时间）→ 编辑重新提交；
再切**沈知微**审核通过 → 自动生成交付单；
切换**顾澜**在「交付记录」打开待确认单 → 查看脱敏客户确认页与质量指标 → 填写备注确认；
最后在交付单详情查看完整状态轨迹。

## 需求与实现对照

| 需求 | 实现 |
| --- | --- |
| Vue3 + Pinia + Vue Router 前端 | `web/src`：Pinia stores（auth/toast/netlog/perf）、`router/index.js` |
| Node + Express + SQLite 本地模拟接口 | `server/src/server.js` + `db.js`（`node:sqlite`）+ `seed.js` |
| 研发建配方单、填原料配比与工艺参数 | `views/FormulaEditorView.vue`：动态原料行、配比合计仪表（=100% 校验、一键归一、用量按批量自动换算）、动态工序行、四类品类工艺模板一键填充 |
| 提交品控审核 | `POST /api/formulas/:id/submit`，事件轨迹 `submit/resubmit` |
| 退回写原因并留时间和人 | `ReviewDialog.vue` + `POST /review`：原因 <5 字前后端均拒绝；`events` 表记录 actor/role/reason/ISO 时间，详情页红色横幅 + `Timeline.vue` 展示 |
| 通过后生成交付单给客户确认 | 审核通过事务内自动创建 `deliveries` + `delivery/create` 事件；`DeliveryDetailView.vue` 客户确认面板（备注可选） |
| 首页首屏性能扎实 | 首页即路由 chunk；全局样式与组件按需；FCP/LCP 用 PerformanceObserver 实测；骨架屏；见下「性能对比」 |
| 路由按模块拆包懒加载，进交付详情才拉 chunk | 8 个视图全部 `() => import()`；构建产物每个视图独立 chunk（交付详情 gzip ≈ 4.8KB），共享组件（VirtualList/LazyImage/Timeline/ReviewDialog）与 vendor-vue（gzip ≈ 43KB）再分包；首页「构建产物体积排行」直接读取构建 manifest 实测数据 |
| 配方库/交付记录长列表虚拟滚动 | `components/VirtualList.vue`（定高行 + 可视窗口 + overscan + ResizeObserver + 触底加载），240/111 条数据 DOM 只保留约一屏行 |
| 缩略图/原料图进入视口才加载 | `components/LazyImage.vue`：IntersectionObserver（rootMargin 240px）命中才设置 `src`；图片为服务端生成的本地 SVG（`/api/assets/thumb/*`），无外部依赖 |
| 加载中骨架屏且占位不跳变 | 所有图片用 `aspect-ratio` 固定占位 + shimmer；列表/详情/队列均有等尺寸骨架 |
| 页面上看各路由与公共依赖体积排行 | `components/BundleRanking.vue` 消费 `bundle-stats.json`（`scripts/bundle-report.mjs` 读 manifest + 实测 raw/gzip），支持 gzip/原始切换与分类筛选 |
| 同页切换优化前后对比，展示 FCP 与 LCP | `components/PerfCompare.vue`：分段切换「优化后（本页 PerformanceObserver 实测）/ 优化前（基线）」，含数值卡、对比条、降幅与优化手段说明；基线数据由 `scripts/playwright-check.mjs` 用系统 Chrome Headless 对**未优化基线构建**（`web/vite.baseline.config.js`：单包 218KB/gzip 77KB、240 行全量 DOM、图片即时加载）3 次实测中位，写入 `web/public/perf-baseline.json` |
| 模拟接口按延迟和分页返回 | 全局 `/api` 延迟 260–580ms 随机（`MOCK_DELAY_MS` 可调，设 0 关闭）；所有列表支持 `page/pageSize`，返回 `{items,total,page,pageSize,hasMore}`；配方支持状态/品类/关键词过滤与多状态 |
| 快速切换路由旧请求取消、不覆盖新数据 | `api/http.js` 支持 AbortSignal；`composables/usePagedList.js`（`usePagedList`/`useAbortable`/`useDetailResource`）每次新请求 abort 旧控制器 + 会话序号双重保护；顶栏「请求监控」抽屉（`RequestDrawer.vue`）实时展示成功/进行中/已取消记录 |
| 客户确认页只读、隐藏内部配方比例 | 服务端按 `x-user-id` 角色投影：客户取交付详情时 `ingredients.ratio/amount_g` 置空、`steps` 清空、轨迹仅保留交付节点与通过节点；前端客户视图不渲染配比表 |
| 交付单可见状态变更轨迹 | 交付详情合并「配方全链路事件 + 交付事件」按时间排序，`Timeline.vue` 展示动作/角色/人/时间/状态流转/退回原因/确认备注 |

## 目录结构

```
workspace/
├─ package.json                # 根脚本：install:all / dev / build / start / seed
├─ scripts/
│  ├─ dev.mjs                  # 一键并发启动 API + Vite（带前缀日志）
│  ├─ bundle-report.mjs        # 构建体积分析 → web/public|dist/bundle-stats.json
│  └─ playwright-check.mjs     # 性能实测 + 全流程 E2E + 截图（输出 .verify/result.json）
├─ server/
│  ├─ package.json
│  └─ src/
│     ├─ db.js                 # node:sqlite 连接、建表、ID 序列、时间
│     ├─ seed.js               # 确定性伪随机播种（240 配方 / 111 交付 / 全轨迹）
│     └─ server.js             # Express 路由、延迟分页、角色脱敏、SVG 缩略图、静态托管
└─ web/
   ├─ vite.config.js           # 别名 / 代理 / manifest / vendor-vue 分包
   ├─ vite.baseline.config.js  # 优化前基线构建（inlineDynamicImports → 单包）
   ├─ baseline.html + src/baseline/  # 基线旧版首页（全量渲染 240 行 + 即时图片）
   ├─ public/                  # favicon、bundle-stats.json、perf-baseline.json（生成物）
   └─ src/
      ├─ main.js / App.vue / router/index.js
      ├─ api/http.js           # fetch 封装 + AbortSignal + 请求日志 + 角色头
      ├─ stores/              # auth / toast / netlog / perf（Pinia）
      ├─ composables/usePagedList.js
      ├─ components/           # Icon、LazyImage、VirtualList、Timeline、Modal、
      │                       # ReviewDialog、RoleSwitcher、RequestDrawer、
      │                       # PerfCompare、BundleRanking、ToastHost、StatusBadge
      ├─ views/               # Home / FormulaLibrary / FormulaEditor / FormulaDetail
      │                       # QcReview / DeliveryList / DeliveryDetail / NotFound
      └─ styles/main.css       # 设计令牌与全部基础样式
```

## 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查（不延迟） |
| GET | `/api/meta` | 用户/角色/品类元数据 |
| GET | `/api/stats/overview` | 首页 KPI、品类分布、最近 10 条事件 |
| GET | `/api/ingredients?page&pageSize&q&category` | 原料库分页 |
| GET | `/api/formulas?page&pageSize&q&status&category&creatorId` | 配方分页（`status` 支持逗号多值） |
| GET | `/api/formulas/:id` | 配方详情（含配料/工序/轨迹；客户角色脱敏） |
| POST | `/api/formulas` | 新建草稿（校验配比合计=100%、≥2 原料/工序） |
| PUT | `/api/formulas/:id` | 编辑草稿/退回单（版本+1，重建配料工序） |
| POST | `/api/formulas/:id/submit` | 提交 / 退回后重提 |
| POST | `/api/formulas/:id/review` | `{decision:'approve'|'reject', reason}`；退回原因必填；通过即建交付单 |
| GET | `/api/deliveries?page&pageSize&q&status&customerId` | 交付分页（客户身份强制只看自己） |
| GET | `/api/deliveries/:id` | 交付详情 + 配方快照 + 合并轨迹（客户脱敏/越权 403） |
| POST | `/api/deliveries/:id/confirm` | 客户确认（仅本客户、仅待确认） |
| GET | `/api/assets/thumb/:kind/:id.svg` | 本地生成的配方/原料 SVG 缩略图 |

所有请求可带 `x-user-id` 头模拟身份（前端由顶栏角色切换器自动注入，存于 `localStorage.rds-user-id`）。

## 性能工程与验证

- 构建分析：`npm run build` 后首页「构建产物体积排行」即展示真实数据；也可直接查看 `web/public/bundle-stats.json`。
- 优化前后实测：`node scripts/playwright-check.mjs`（需根目录已安装 `playwright`，并使用本机 Chrome/Edge；脚本会自动构建产物之外启动 :3002 服务、测量、走查并把截图写入 `.verify/`，结果见 `.verify/result.json`）。
- 快速切换路由时打开顶栏「请求监控」，可看到 `/api/deliveries/d-xxxx` 请求状态变为「已取消」。
- 虚拟滚动：配方库/交付记录列表滚动时 DOM 行数恒定在可视窗口 + overscan。

## 说明

- 数据为本地模拟：SQLite 文件位于 `server/data/recipe-delivery.db`（WAL 模式），删除该文件或 `npm run seed -- --force` 可重置。
- 所有图片均为接口按数据配色即时生成的 SVG，无任何外部网络资源依赖，离线可用。
- 这是一个演示/验收系统：身份切换为本地模拟，未实现真实鉴权与密码体系。
