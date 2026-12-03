# 市集摊位模块拼装与整排重排工具

SolidJS + three.js 实现的棚架摊位拼装工具：从场地柱网平面出发，按招商名单把单开间/双开间/带背板模块拼成主通道两侧的整排，改任一摊位尺寸后整排沿连接件自动重推，背板高度、立柱落点、陈列台占位、主通道净宽联动刷新，并产出搭建商备料清单与主办方柱网落点报告。

## 技术栈与结构

- SolidJS 1.9（store + memo 响应式）、three.js 0.187（3D 场景）、Vite 8、TypeScript 5.9（strict）、Vitest 5。
- 分层：
  - `src/domain/` 纯函数领域引擎（类型、重排、连接件、进深求解、柱网、目录、场地/名单工厂），不依赖 DOM 与框架。
  - `src/state/` Solid store、actions（带撤销/重做与连续编辑合并）、localStorage 持久化。
  - `src/three/` 命令式 SceneController，通过幂等 `sync(project, result)` 与 Solid 桥接。
  - `src/ui/` Solid 组件（三栏布局）与纯展示函数。
  - `src/export/` 备料 CSV、柱网落点 JSON、文件下载。
  - `src/data/` 样例场地（含柱网）、厂商目录、招商名单。

## 命令

```bash
npm ci          # 安装依赖
npm run dev     # 开发服务器
npm test        # 51 个单测/集成测试(vitest,node 环境)
npm run typecheck
npm run build   # tsc --noEmit + vite 生产构建
npm run preview # 预览构建产物
```

## 11 个使用场景与操作路径

1. **场地平面与柱网**：打开即见矩形场地、正交柱网（柱体 + C-xx-xx 编号）、中央主通道。
2. **名单定量两排列**：左栏「摊位」按北排（临街 N-xx）/南排（内侧 S-xx）分组，生鲜/熟食/杂货三色，沿 X 首尾相接。
3. **逐摊套模块**：选中摊位 → 右栏框架下拉选单开间/双开间/熟食操作台，背板下拉选背板或无背板。
4. **连接件方向校验**：相邻两摊都选 FR-D-R（右扩展口）→ 接缝块变红、冲突面板报「连接件错位」（RIGHT/NONE）；右摊改 FR-D-L（左扩展口）→ 变绿并挂 CON-EXP 连接件。
5. **临街排整体换带背板双开间**：左栏切「排」→ 选中排 → 右栏「整排换带背板双开间」（FR-D-R + BB-DOUBLE），宽度翻倍、背板齐现，可一键恢复单开间。
6. **改尺寸整排重推**：右栏宽/深/高数字输入（连续输入合并为一个历史快照），其后摊位顺推、背板高度与立柱落点跟随，撤销一次回退。
7. **主通道净宽回收**：底部状态条只读展示实测净宽/最小要求/是否触发整排回收；回收算法（两排各外移、临街排边界不足时份额转移、越界报错）由 `reflow.test.ts` 单测验收。
8. **陈列台随进深重算**：改进深后橙色陈列台按框架比例重算并钳制在 0.3–0.8m，贴通道侧。
9. **三个导出**：工具条导出拼装示意 PNG、棚架备料 CSV（UTF-8 BOM，按 SKU 汇总框架/背板/连接件/立柱/陈列台）、柱网落点 JSON（每摊 footprint、立柱偏差、连接件、通道、冲突摘要）。
10. **单改双顶开隔壁背板 → 收进深再顺排**：选中 S-03 → 换 FR-D-COOK（带 0.35m 朝前挑出）→ 出现 FOOTPRINT_OVERLAP 红框 → 点「收隔壁进深再顺排」，贪心每轮 0.05m 收缩同排邻居直到进深 ERROR 清零，摘要列出每摊调整；邻居到最小进深仍不满足时保留冲突并提示。
11. **软吸附/撤销重做/持久化**：柱网偏差只产生 WARNING 不改坐标；工具条撤销/重做；「保存到本地」写 localStorage，刷新恢复；「重置样例」清档回退。

## 无头浏览器冒烟（可选）

需要本机 Chrome，启动带远程调试的独立实例后运行：

```bash
# 1) 启动 Chrome(独立 user-data-dir,避免干扰其他页面)
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu `
  --remote-debugging-port=9222 --user-data-dir="$env:TEMP\chrome-smoke" about:blank
# 2) 冒烟脚本(需先 npm run dev)
node scripts/smoke.mjs http://localhost:5199/          # 挂载/点选/换框/冲突/排模板
node scripts/smoke-scene10.mjs http://localhost:5199/ # 场景 10 全链路
node scripts/smoke-export.mjs http://localhost:5199/  # CSV/JSON 导出与持久化
```

脚本通过 CDP（Node 内置 WebSocket，无新依赖）驱动真实浏览器，断言零运行时错误。
