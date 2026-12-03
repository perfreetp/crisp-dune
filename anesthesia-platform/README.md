# 围手术期麻醉协同平台

麻醉医生、手术室护士、复苏随访护士三方共用的围手术期协同系统。
前端 Vue 3 + Pinia + Vue Router + TypeScript + Vite；后端 Express + 内置 `node:sqlite`（零原生依赖，数据落本地 SQLite 文件）。

## 快速开始

```bash
cd anesthesia-platform
npm install            # 安装 workspace 依赖
npm run seed           # 初始化 SQLite 与演示数据
npm run dev            # 同时启动后端(3001) 与前端(5173)
```

打开 http://127.0.0.1:5173 ，用下列账号登录（密码统一 `123456`）：

| 用户名 | 姓名 | 角色 | 主功能 |
| --- | --- | --- | --- |
| `chenys` | 陈医生 | 麻醉医生 ANESTHESIOLOGIST | 术前评估、麻醉单审签、术中记录 |
| `wanghuli` | 王护士 | 手术室护士 NURSE_OR | 术中给药/体征记录 |
| `zhaoosu` | 赵复苏 | 复苏随访护士 NURSE_PACU | Aldrete 出室、24h/48h 随访 |

> access token 有效期故意设为 60 秒（`server/.env` 的 `ACCESS_TTL`），方便现场观察刷新排队。

其他命令：`npm run gen:types`（契约→TS 类型）、`npm run build:web`（生产构建）、
`npm run dev:server` / `npm run dev:web`（单独启动）、`npm run test:request`（请求层测试，需后端在跑）。

## 业务功能

- **术前评估页**：录入 ASA 分级、气道评估（多选）、过敏史、麻醉方案，保存草稿后「提交上级医生审签」，
  上级可通过/驳回（带审签意见），状态机 `DRAFT → SUBMITTED → APPROVED/REJECTED`。
- **术中记录页**：按时间轴合并展示给药与生命体征事件；轮询刷新间隔可调（手动/3/5/10/30 秒）；
  支持录入六类体征与药品目录给药，记录单可开始/结束。
- **复苏出室页**：Aldrete 五项（活动/呼吸/循环/意识/SpO₂，各 0–2 分）实时合计，≥9 分方可办理出室，
  系统附加自动判定结论。
- **术后随访页**：复苏随访护士在术后 24h、48h 两个时间窗分别填镇痛 NRS（0–10）与恶心呕吐分级，
  同一记录同一时间窗仅一份、可修订。

## 接口契约先行

`contracts/apis.json` 是唯一事实源：枚举、数据模型、24 个端点的方法/路径/请求体/响应/角色/合并/缓存策略。
`contracts/generate-types.mjs` 据此生成 `web/src/types/api-types.ts`（含 `ENDPOINTS` 运行时元数据）。
前端 `web/src/api/index.ts` 的合并与缓存行为直接读取该元数据，改契约后重新生成即自动跟随。
统一响应包络 `{ code, message, data }`，`code=0` 成功。

## 请求层关键设计（`web/src/api/http.ts`）

1. **双 token 与刷新排队**：登录拿 access/refresh token。access 过期时所有并发请求收到 401 后进入同一队列，
   刷新走**单飞**（只发一次 refresh），成功后队列**按原顺序重放**；刷新失败仅触发**一次**全局会话失效弹窗，
   绝不是每个请求各弹一个登录框。refresh token 服务端轮转，旧 token 重放即失效。
2. **800ms 同参合并**：相同方法+URL+参数的请求，在首个请求发起后的 800ms 窗口内共享同一个 Promise，
   只发一个网络请求，合并计数实时累加。窗口判断基于固定起始时间戳，无定时器泄漏。
3. **版本化缓存**：字典与药品目录等走 localStorage 缓存，key 形如
   `ap.cache:<entity>:<版本号>:<url>`；后端数据变更抬升版本号后旧 key 整体失效（按版本 purge），穿透回源。
4. **多页签同步**：BroadcastChannel（storage 事件兜底）广播 login/logout/session-expired，
   一个页签登录或退出，其余页签自动跟随。
5. **请求面板**：右下角常驻面板 + 独立「请求面板」页，实时显示在途、排队、合并、缓存命中、刷新、401 中转计数
   与最近 60 条事件流，并提供合并/缓存/排队三类一键演示触发器。

## 请求层测试

`web/tests/request-layer.test.ts` 对接真实本地后端，用 esbuild 打包后交给 `node:test`，覆盖：
800ms 同参合并（5 连发→1 请求）、版本化缓存命中与抬版本失效、access 过期单飞刷新+排队按序重放、
刷新失败仅一次全局回调、双 BroadcastChannel 跨页签投递。先 `npm run dev:server`，再 `npm run test:request`。

## 目录结构

```
anesthesia-platform/
├─ contracts/apis.json          # 接口契约（唯一事实源）
├─ contracts/generate-types.mjs # 契约 -> TS 类型生成器
├─ server/                      # Express + node:sqlite
│  └─ src/{db,lib,routes}       # 数据层/JWT/中间件/各业务路由
└─ web/                         # Vue3 + Pinia + Vue Router
   └─ src/{api,stores,router,views,components,lib}
```
