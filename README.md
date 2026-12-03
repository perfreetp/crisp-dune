# 叶片吊装布置校核系统

在叶片三维模型旁布置吊装吊点与检修吊篮平台，并实时校核设备与叶片是否碰撞的桌面端 Web 应用。

- **界面框架**：Svelte 5（runes 响应式）+ Vite + TypeScript
- **三维引擎**：PlayCanvas 1.77（WebGL，自绘参数化叶片网格）
- **测试**：Vitest（纯算法 30 个用例）

## 启动

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # 单元测试
npm run build    # 生产构建到 dist/
```

## 功能与对应实现

| # | 功能 | 实现位置 |
|---|------|----------|
| 1 | 导入叶片分段模型，叶根→叶尖显示分段与主梁 | `lib/importer.ts`、`lib/bladeGeometry.ts`、`engine/bladeLayer.ts` |
| 2 | 吊点库拖放到叶片，吸附主梁/蒙皮并显示三维坐标 | `bladeGeometry.pickBlade/projectToSpar/projectToSkin`、`engine/pickScene.ts` |
| 3 | 吊臂角度滑块，吊臂/吊索随动，碰叶片高亮接触区 | `lib/crane.ts`、`engine/craneLayer.ts`、`bladeLayer.setHighlights` |
| 4 | 检修吊篮平台，调高度/伸出距离，实时间隙显示 | `lib/collision.basketBladeGap`、`engine/basketLayer.ts` |
| 5 | 吊点 >2 按受力线连成吊装示意，超角度范围标红 | `crane.forceLines`、`store.writeSlingAngles` |
| 6 | 叶轮锁定切换，锁定时相对固定，未锁定可整体转动 | `store.toggleLock/setAzimuth`、`rotorRoot` 节点 |
| 7 | 保存方案、另存对比、切换时整体替换 | `store.saveScheme/saveAsScheme/switchScheme` |
| 8 | 包围盒逐段碰撞比对，侧栏列接触分段并跳转视角 | `lib/collision.checkCollisions`、`store.requestFocus` |

## 坐标系约定

业务采用叶片局部约定：**x 沿展向（叶根 0 → 叶尖 L）、y 挥舞、z 竖直向上**。
PlayCanvas 是 y-up，引擎用一个旋转 +90° 的 `worldRoot` 节点做坐标换算，
所有几何与算法都在业务坐标系下计算，仅在渲染层转换。

- 叶片剖面：NACA 风格厚度分布，按站位表（弦长/扭转/预弯/相对厚度）放样成闭合网格
- 主梁：弹性轴（四分之一弦点）中心线 + 两条帽缘边线；落点弦向落在帽缘窗口内即吸附主梁
- 碰撞：设备定向盒 8 角点变换到叶片局部系重算 AABB，与各分段 AABB 逐段求交

## 模型导入格式（JSON）

`public/sample-blade.json` 是可直接导入的样例：

```jsonc
{
  "name": "叶片名",
  "length": 45,
  "spar": { "halfWidthRatio": 0.09, "centerChord": 0.27 },
  "stations": [{ "r": 0, "chord": 3.2, "twist": 12.5, "prebend": 0, "thickness": 1.0 }],
  "segments": [{ "id": "b1", "name": "叶根段", "rStart": 0, "rEnd": 6 }]
}
```

`segments` 可省略，系统按站位自动切分。字段非法时导入器抛出中文错误提示。

## 目录结构

```
src/
  lib/        纯数据与算法（无引擎依赖，可单测）
    types.ts          全部数据类型
    math.ts           向量/射线/AABB
    bladeGeometry.ts  参数化叶片、拾取吸附
    crane.ts          吊机几何、吊索角度、受力线
    collision.ts      包围盒碰撞、吊篮间隙
    importer.ts       模型 JSON 解析校验
    store.svelte.ts   Svelte 5 全局状态
  engine/     PlayCanvas 场景层
    sceneBase.ts      应用/灯光/坐标框架/射线
    pickScene.ts      交互与逐帧校核编排
    bladeLayer / craneLayer / basketLayer / orbitCamera / meshFactory
  components/ Svelte 界面（顶栏、左右侧栏、HUD）
tests/      Vitest 用例
```

## 操作说明

- 左键拖动旋转视角，右键/Shift 平移，滚轮缩放
- 点左侧吊点库条目后，在叶片上点击放置；也可双击叶片快速加主吊点
- 拖动场景中已有的吊点可重新吸附；落点自动判定主梁或蒙皮
- 右侧滑块实时调整吊机与吊篮；接触分段在右栏列出，点击即跳转该分段视角
