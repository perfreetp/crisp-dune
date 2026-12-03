# 星轨对战大厅

基于 React 18 + Ant Design 5 的跨端对战大厅,服务 **玩家 / 战队管理员 / 平台运营** 三种角色。
前端 Vite,后端为本地模拟接口服务(Express + Node 内置 `node:sqlite`),匹配状态通过 **SSE 推送** 而非轮询,数据落 SQLite(`data/lobby.db`,首次启动自动建表播种)。

## 运行

```bash
npm install
npm run dev        # 同时起模拟接口服务(:3001)和前端(:5173,被占用时自动顺延)
```

浏览器打开终端里 Vite 输出的地址即可。也可分开跑:`npm run server` / `npm run client`。

## 页面

| 路由 | 页面 | 说明 |
|---|---|---|
| `/` | 大厅 | 按游戏/模式筛选房间;卡片展示房主段位与人数(圆点+数字);点击进入详情 |
| `/rooms/:id` | 约战详情 | 对阵信息、加入申请、管理员审核(通过/拒绝)、开赛;右侧时间线记录每个状态的操作人与时间 |
| `/matchmaking` | 匹配等待 | 排队人数、预计等待时长;人满后由 SSE 推送自动推进 排队→匹配成功→对战中→结算 |
| `/records` | 战绩卡片 | 胜负、连胜、积分变化;一键生成分享图片(html2canvas) |
| `/leaderboard` | 赛季榜单 | 分赛区/段位筛选;游标分页 + react-window 虚拟滚动,上千条流畅滚动加载 |

## 关键设计

- **推送而非轮询**:`GET /api/events` 是 SSE 长连接,前端 `src/push.js` 是事件总线;房间申请/审核/开赛、匹配队列推进、战绩结算都通过它实时到达各页面。
- **主题不闪白**:亮暗模式与战队品牌色(苍穹蓝/赤霄红/凌云紫/沧浪绿)统一走 CSS 变量;`index.html` 内联脚本在首帧前从 localStorage 恢复 `data-theme`/`data-brand`,首屏变量直接写在内联 `<style>` 里,JS 加载前背景已正确。antd 侧通过 `ConfigProvider` 的 algorithm + `colorPrimary` 同步。
- **三档断点**:Flex/Grid 实现,大厅卡片手机 1 列 / 平板(≥768px)2 列 / 桌面(≥1200px)4 列;详情页 ≥992px 双列。
- **角色权限**:顶栏切换角色。玩家可申请加入;战队管理员/平台运营可审核申请、确认开赛,操作会带操作人写入 `room_events`。
- **数据**:SQLite 表 `players / rooms / applications / room_events / matches / match_records / season_records`,榜单查询走 `(season, region, rank, points)` 索引 + `ROW_NUMBER()` 游标分页。

## 目录

```
server/    db.js(建表) seed.js(种子:200 玩家/40 房间/3400 赛季记录) index.js(API + SSE + 匹配模拟)
src/
  store.jsx        全局状态(主题/角色/当前用户)
  theme.js         品牌色与 antd token 映射
  push.js          SSE 事件总线
  api.js           请求封装
  pages/           Lobby / RoomDetail / Matchmaking / Records / Leaderboard
```
