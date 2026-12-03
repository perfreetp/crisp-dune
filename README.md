# 社区更新改造进度播报

一个可离线运行的社区改造进度填报、核验与居民播报应用。前端 React + Vite（手写 Service Worker + IndexedDB），后端零依赖 Node HTTP 服务 + 内置 SQLite（`node:sqlite`），本地一键起模拟接口。

## 三种身份与三个模块

| 身份 | 模块 | 能做什么 |
| --- | --- | --- |
| 施工员 | 施工进度更新 | 按工地面貌填报工序名、完成百分比、多张现场照片、预计完成日；离线可填可拍，联网自动补发 |
| 社区工作人员 | 核验发布 | 核验单据（通过/驳回带原因），通过后向订阅居民 fan-out 通知；回复居民提问 |
| 居民 | 居民时间轴 | 订阅工地、接收带工序名与变更摘要的通知、点赞、提问；通知点击直达工地时间轴 |

单据状态流转：`施工中 → 待核验 → 已通过`（另有 `已驳回`，施工员可整改重报）。**只有核验通过的单据才对居民可见并产生通知。**

## 快速开始

```bash
npm install
npm run seed     # 初始化 SQLite 演示数据（4 个工地、三类演示账号、历史单据/照片/通知）
npm start        # 构建前端并启动后端，访问 http://localhost:8817
```

开发模式（前端热更新 + 后端并行）：

```bash
npm run dev      # 后端 8817，Vite 5173（/api、/uploads 自动代理）
```

演示账号（登录页直接选择，无需密码）：

- 施工员：王建国 / 李大力
- 社区工作人员：陈文静
- 居民：张阿姨（订阅全部工地）/ 刘大爷

## 测试

```bash
npm run test:api   # 29 项后端接口冒烟测试（含分片上传、断点续传、核验、通知、问答全链路）
npm run test:e2e   # 36 项真实 Chrome（CDP）端到端测试，含模拟断网/恢复
```

## 核心能力实现

### 分片上传 + 断点续传（不重复上传）
- 客户端把每张照片切成 256KB 分片，先全部写入 IndexedDB（`chunks` 仓），再逐片上传。
- 协议四步：`/api/uploads/init` → `/chunk/:n` → `/complete`，另有 `/status` 对账。
- `init` 以内容指纹 `clientFileKey` 幂等：同一文件刷新/重进后直接拿回服务端已收分片序号，**只补传缺失分片**；分片接口本身也幂等，重复片直接 ACK。
- 断网时上传自动暂停（`paused`），网络看门狗探测到恢复后从断点续传；每张照片在 UI 上有独立的进度条与状态。

### 离线队列与批量补发
- 离线时施工员仍可填进度、拍照片：单据进 `outbox` 仓、照片分片进 `chunks` 仓。
- 联网后同步引擎按序补发：先确保照片全部上传完成，再创建单据；点赞、提问、订阅变更同样走队列。
- 补发失败的条目单独列出，支持单条重试与全部重试。

### 离线浏览
- Service Worker 采用 app-shell 模式：导航与构建资源缓存优先，离线也能启动应用；照片用 stale-while-revalidate 缓存。
- IndexedDB 缓存工地列表与每个工地最近 30 条已发布进度，登录态也持久化，离线重载后身份不丢。

### 时间轴与虚拟渲染
- 工地时间轴按日期倒序、游标分页增量加载（每页 15 条）。
- `VirtualList` 动态测量行高，只渲染视口上下各 8 条缓冲，长列表保持流畅；通知跳转带 `?progress=id` 时自动翻页直到定位并高亮目标单据。

## 目录结构

```
server/
  src/
    index.js          HTTP 入口、静态托管、SPA fallback
    db.js             node:sqlite 表结构
    seed.js           演示数据
    auth.js           三种身份的会话登录
    sites.js          工地、订阅
    progress.js       单据 CRUD、游标分页、核验、点赞、问答、变更摘要
    uploads.js        分片上传/续传/合并
    notifications.js  居民通知、工作人员待办
web/
  src/
    lib/              api、IndexedDB、网络看门狗、上传管理器、outbox 同步引擎、虚拟列表 hooks
    components/       VirtualList、PhotoUploader、ProgressCard、LikeAsk、OutboxPanel 等
    pages/            WorkerPage / StaffPage / ResidentPage / SiteTimelinePage 等
    public/sw.js      Service Worker
scripts/
  smoke.mjs           后端接口测试
  e2e-cdp.mjs         浏览器端到端测试（零依赖，CDP + 内置 WebSocket）
```

## 技术说明
- 后端零第三方依赖：HTTP 服务与 SQLite 均使用 Node 内置能力，避免原生模块编译。
- 前端仅依赖 React；路由、PWA、状态持久化均为手写实现，打包 gzip 后约 62KB。
- 数据文件位于 `server/data/app.db`，上传文件位于 `server/uploads/`（均已 gitignore）。
