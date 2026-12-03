# 🍊 果园农事资源日历协作系统

把**地块、打药机、采果队**按资源分行排进周日历，支持拖拽排期、实时冲突标红、按周/按几日重复作业、
多时区排期、待排作业池与批量保存的农事协作系统。

技术栈：**React 18 + Vite + Zustand + React Router v6**，后端为零依赖的本地 Express 模拟接口。

## 快速开始

```bash
npm install
npm run dev        # 同时启动模拟接口(8797) 与前端(5173)，浏览器打开 http://localhost:5173
```

> 8797 端口被占用时可用 `API_PORT=9000 npm run dev`（前端代理自动跟随）。
> 模拟数据落在 `server/db.json`，删除后重启即重新播种；也可用页面底部「重置演示数据」。

## 四个页面

| 路由 | 页面 | 能力 |
| --- | --- | --- |
| `/calendar` | 日历主视图 | 资源分行周网格、拖拽改时间/换资源、实时冲突提示、重复作业展开折叠、明日高亮、骨架屏、待排作业池、临时排期行 |
| `/plan` | 作业计划单 | 全部作业定义清单、重复规则文案、明日到期/重复/地块筛选、单次例外表 |
| `/ledger` | 资源台账 | 地块/打药机/采果队分组、本周占用时长与冲突统计、排期预览 |
| `/conflicts` | 冲突处理 | 硬冲突（同机械同时段两块地）与软冲突（同地块并行）、冲突原因、一键改派/顺延 |

## 需求实现对照

- **资源分行日历 + 拖拽改时间段**：HTML5 拖放，30 分钟吸附；可同资源平移，也可拖到其他资源行改派。
- **重叠实时提示**：拖动中即调用 `findLiveConflicts`，浮层显示占用方地块与重叠分钟数；松手后冲突块红色脉冲动效。
- **周/按几日重复展开**：`recurrence.freq = weekly | days`，前端在本地按窗口展开；可整串折叠只留首个，或逐串展开。
- **只改这一次 / 改整串**：单次修改生成 `exceptionOf` 例外作业（或 `cancelled` 取消本次），整串修改平移父定义并清除旧例外。
- **时区切换不乱**：存储一律 UTC（`*Utc` 字段），渲染按果园 IANA 时区；切换时以视图中部为锚点在新时区重算周一，绝对排期不变。
- **待排作业池 → 临时行**：池卡片拖到临时排期行或任意资源行，弹窗补全地块编号、作业类型、机手、药剂/肥料名、用量。
- **同机双地块标红 + 原因**：`detectConflicts` 输出冲突分组，原因精确到资源、两个地块、重叠时长。
- **底部批量保存**：所有改动先进本地草稿（localStorage 持久化，刷新不丢），保存栏统一提交；显示请求序号。
- **请求序号防重复提交**：`X-Request-Seq` 头，服务端按序号缓存结果，重放直接返回上次响应，不产生重复作业。
- **失败条目定位**：服务端 207 返回结构化 `failures`，带日期（`day`）、地块、类型与原因；成功条目入库、失败条目保留本地。
- **按周增量拉取**：`GET /api/jobs?from&to&weekKey`，按周缓存去重，切周时显示骨架屏；失败可重试且不影响本地草稿。
- **接口失败重试 + 保留改动**：页面内可注入 500 故障演练；失败后草稿原样保留，重试沿用同序号保证幂等。
- **到期前一天高亮**：按果园时区判定“明天”，作业块琥珀色描边、列表行/日期列同步高亮。

## 目录结构

```
server/
  index.js          Express 模拟接口：周拉取、批量 upsert/delete、幂等、故障注入、JSON 持久化
  seed.js           演示数据（含每周/每3天/每2天重复系列与一组内置硬冲突）
src/
  api/client.js     fetch 封装、请求序号、网络级自动重试、结构化 ApiError
  lib/datetime.js   纯函数时区引擎（墙钟↔UTC、周锚点、明日判定、吸附）
  lib/recurrence.js 重复展开（weekly/days、exception/cancelled）
  lib/conflicts.js  硬/软冲突检测与拖动实时检测
  store/            Zustand 单 store：服务端数据 + 本地草稿 + 派生周视图
  pages/ components/ 四个页面与日历网格、弹窗、保存栏、作业池
scripts/
  unit-test.mjs     17 项纯函数测试（时区/展开/冲突）
  smoke-test.mjs    16 项接口测试（幂等/207/故障/重置）
  e2e-test.mjs      31 项 Playwright 端到端测试（真实浏览器全流程）
```

## 测试

```bash
npm run test:unit   # 纯函数：时区换算、重复展开、冲突检测
npm run test:api    # 需先启动 npm run dev:api
npm run test:e2e    # 需先启动 npm run dev（接口+前端）
npm test            # 依次跑三套
```

## 数据模型要点

- 作业 `Job`：`resourceId / plotNo / taskType / operator / productName / dose / startUtc / endUtc`
  + 可选 `recurrence { freq, interval, untilUtc }` 与 `seriesId`
- 单次例外：带 `exceptionOf`（父作业 id）+ `exceptionOfStartUtc`（该次原始起点），`status: 'cancelled'` 表示本次取消
- 本地草稿：`{ op: 'insert'|'update'|'delete', job?, id? }` 顺序回放，localStorage key 为 `orchard-calendar-drafts-v1`
