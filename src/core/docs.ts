// 交付文档的唯一内容源：应用内导出的 md 与仓库 docs/ 由同一份内容生成。
import { PALETTE, FAMILY_META, ART_SPEC, CAMERA_SPEC } from './palette.ts';
import { FRAME_COUNT, BUG_FRAME } from './types.ts';
import { poseForFrame } from './frames.ts';

function paletteTable(): string {
  const rows = PALETTE.map((c) =>
    `| \`${c.hex}\` | ${c.name} | ${FAMILY_META[c.family].label} | ${c.usage} |`).join('\n');
  return rows;
}

export function paletteConventionMarkdown(): string {
  return `# 像素场景 · 色板与图层约定（致主美 / 引擎程序）

> 项目：阿偶的小院 · 像素场景拼搭工坊（Pixel Scene Studio）
> 版本：v1.0 ｜ 适用：46911 角色场景交付 ｜ 生成于工具导出包 \`docs/色板与图层约定.md\`

## 1. 风格参考与像素密度（已标注结论）

- 风格方向：**16-bit 横版像素 / 暮色村口**；参考图与竞品截图共同特征：粗 1px 轮廓、限定色板、同色系装饰成组铺陈、前景粒子层营造氛围。
- 像素密度：
  - 基准单位 **1 格 = 1 美术像素**；设计视口 **480 × 270 格（16:9）**。
  - 角色「阿偶」身高 **${ART_SPEC.pixelDensity.characterHeightCells} 格**（头 11 + 身体 9 + 腿 7，部件重叠拼接）。
  - 交付倍率 **@${ART_SPEC.pixelDensity.exportScale}x**：角色部件 PNG 按像素图 1:1 绘制后 ×4 导出；引擎内纹理过滤必须设为 **Point / Nearest**，关闭 mipmap 或使用像素专用采样。
  - ${ART_SPEC.pixelDensity.referencePpiNote}
- 相机（策划镜头需求）：
  - 引擎逻辑分辨率 **${CAMERA_SPEC.viewW} × ${CAMERA_SPEC.viewH}**，设计坐标系 480×270，缩放比 2.0。
  - ${CAMERA_SPEC.follow}
  - 镜头缩放范围 ${CAMERA_SPEC.zoomRange[0]}×–${CAMERA_SPEC.zoomRange[1]}×；安全区四边各 ${CAMERA_SPEC.safeMargin} 格。
  - 构图灰模：地平线 y≈158；角色锚点 (240, 238)（脚底中心）；三层纵深：远景 y 40–150、中景 y 120–210、近景 y 200–270。
${CAMERA_SPEC.notes.map((n) => `  - ${n}`).join('\n')}

## 2. 限定色板（28 家族色 + 8 中性/强调，共 36 色）

**禁止使用色板外取色**；如需新增色，先在本表登记并经主美确认。同色系装饰合并批次时**只合批次、不改色**——每个像素的 hex 与合并前逐值一致（工具内置颜色审计）。

| HEX | 色名 | 色系家族 | 建议使用占比/用途 |
|---|---|---|---|
${paletteTable()}

## 3. 色系家族与合并批次约定

| 家族 id | 名称 | 代表色 | 合并批次名（导出/引擎） | 说明 |
|---|---|---|---|---|
${Object.values(FAMILY_META).map((f) => `| \`${familyIdOf(f)}\` | ${f.label} | \`${f.color}\` | \`${f.batchName}\` | ${f.desc} |`).join('\n')}

合并规则：
1. 仅 **装饰层（deco）** 参与同色系合并；**角色部件层（character）与粒子层（particle）不合并**，保持独立层级。
2. 合并 = 把同家族的多个装饰层收进一个 **MergeGroup（一个绘制批次 / 一个 ECharts series）**；成员像素数据与颜色原样保留，组内可展开查看、可一键拆分。
3. 合并组在图层面板有明显标记：组行带「合并组 · N 层 · 1 批次」徽章与家族色条，成员行缩进显示并标注「已合并」。
4. 绘制顺序以面板自上而下为准（**上 = 前景 = 后绘制**）；合并组占据组位置的最前成员槽位，拆分后成员按原顺序归位。
5. 性能指标：同屏上限 **1200 个像素装饰 / 8 层粒子**；全部未合并时绘制批次 = 顶层层数；一键按家族合并后批次降至个位数~十几个。

## 4. 图层命名规范（引擎资源）

统一小写、蛇形、带版本号：

\`\`\`
{category}_{subject}_{part?}_{variant}_v{NN}.png
\`\`\`

- category：\`bg\`（背景）、\`char\`（角色）、\`deco\`（装饰）、\`batch\`（合并批次合成图）、\`fx\`（粒子）。
- 角色部件（本次交付）：
  - \`char_xiaoou_head_v01.png\` 头
  - \`char_xiaoou_body_v01.png\` 身体（红衣）
  - \`char_xiaoou_leftarm_v01.png\` **阿偶左臂（角色自身左臂 = 画面右侧部件）**
  - \`char_xiaoou_rightarm_v01.png\` 阿偶右臂（画面左侧部件）
  - \`char_xiaoou_legs_v01.png\` 腿靴
- 背景：\`bg_village_sky_v01.png\`、\`bg_village_mountains_v01.png\`、\`bg_village_hills_v01.png\`、\`bg_village_ground_v01.png\`、\`bg_village_path_v01.png\`。
- 装饰实例：\`deco_{blockId}_{4位序号}_v01.png\`，例如 \`deco_tree_oak_0007_v01.png\`；实例坐标/缩放见 \`scene.json\` 的 \`decorations\`。
- 合并批次：\`batch_{family}_vegetation_v01.png\` 等（见上表 batchName），配 \`scene.json\` 中 \`groups\` 的成员与偏移。
- 所有 PNG 为 **透明背景、@4x、像素无插值**；导入引擎时 Texture Type=Sprite (2D)、Filter Mode=Point、Compression=None（或像素友好压缩）。

## 5. 图层顺序铁律（含第 37 格教训）

面板顺序（前→后 / 绘制晚→早）在 \`scene.json\` 的 \`layers[].order\` 中按 0..N 记录，引擎必须严格按此排序渲染：

\`\`\`
最前(后绘制)  粒子(萤火/余烬) → 角色头 → 左臂 → 右臂 → 身体 → 腿 → 近景装饰 → 中景装饰 → 泥路 → 草地 → 草丘 → 远山 → 天空  最后(先绘制)
\`\`\`

**第 ${BUG_FRAME} 格故障复盘结论**：动画第 ${BUG_FRAME} 格阿偶左臂前摆、压到身体右缘；当时 \`char_xiaoou_leftarm\` 排在 \`char_xiaoou_body\` 之下（先绘制），重叠像素被身体覆盖，表现为「左臂跳了一下」。翻回第 ${BUG_FRAME - 1} 格叠图对比确认位置差后，**把左臂层拖到身体层上面即修复**。引擎侧角色 Rig 的渲染顺序必须保证 \`left_arm > body\`（同理由遮挡关系决定的部件顺序见 scene.json）。

## 6. 粒子层约定

- 每层粒子参数：\`preset / density(0–260) / spread(扩散半径,格) / speed / colors[] / shape\`，见 \`scene.json\` 的 \`particles\`。
- 工具内密度滑杆实时改变粒子数量；扩散滑杆改变活动半径与软边界。
- 引擎映射建议：density → 粒子发射器 Max Particles / Emission；spread → 形状半径（×2 逻辑像素换算，1 格 = 2 引擎单位 @960×540）；colors → 粒子颜色序列（已限定色板）；shape=square 用 \`fx/pixel_square.png\` 并 Point 采样，circle/spark 可用同纹理 + 缩放。
- 同屏粒子层 ≤ 8；压测配置 8 层 × 120~260 粒子下工具帧率达标（见验收自查报告）。
`;
}

export function assemblyGuideMarkdown(): string {
  return `# 角色场景资源拼装说明（交给引擎程序）

> 交付包：Pixel Scene Studio 导出的 ZIP（或工具内「导出资源包」）。
> 目标：把「阿偶的小院」按约定分层接进游戏，复现工具中的拼搭结果与第 ${BUG_FRAME} 格修复后的层级。

## 0. 交付物清单

\`\`\`
scene.json                     # 场景总清单：色板/相机/图层顺序/实例变换/合并组/粒子/40格姿势表
docs/色板与图层约定.md          # 主美色板与命名/顺序约定
docs/拼装说明.md                # 本文件
layers/                        # 每个顶层图层一张 @4x 透明 PNG（角色部件 + 5 张背景板）
deco/                          # 每个装饰实例一张 @4x 像素 PNG（文件名含 blockId 与序号）
batches/                       # 同色系合并组的合成批次图（可选：直接当整层用，或按 scene.json 重新实例化）
fx/pixel_square.png            # 粒子通用像素纹理
\`\`\`

## 1. 导入与像素设置

1. 将 \`layers/\`、\`deco/\`、\`batches/\`、\`fx/\` 导入引擎工程（建议 \`Assets/Art/PixelScene/46911/\`）。
2. 所有纹理：**Filter Mode = Point (No Filter)**、Wrap=Clamp、关闭 Mipmap；Sprite Pivot 按 \`scene.json\` 中图层锚点（角色脚底中心 \`anchorX/anchorY\`）设置，或统一用左上角 +  manifest 偏移。
3. 设计坐标 480×270 格对应引擎逻辑视口 960×540：**1 格 = 2 引擎单位/像素**；@4x PNG 在引擎中按 \`scale = 0.5\`（4x 资源 → 2x 逻辑）或直接以像素为单位配置 PPU=4。
4. 相机：正交，16:9，orthographic size 按 540 高 / 2 换算；按 \`camera\` 节点配置跟随与缩放范围 1.0–1.5。

## 2. 按 scene.json 搭建层级

- \`scene.json.layers\` 数组已按 **order 升序 = 面板自上而下 = 从前到后** 排列；引擎中按数组顺序**逆序创建/绘制**（order=0 最后绘制、在最前）。
- 每个 layer：加载 \`exportFile\`（若有），设置 \`visible / opacity\`；背景层为整板，位置 (0,0) 对应设计坐标原点（@4x 图尺寸 1920×1080 对应 480×270）。
- 角色 5 部件：使用 \`layers/char_xiaoou_*_v01.png\`，基础偏移见 \`layers[].offsetX/offsetY\`（设计格，左上角）；锚点 \`anchorX=240, anchorY=238\` 为脚底中心。
- 装饰实例：\`decorations[]\` 给出 \`x,y\`（左上角格坐标）、\`blockId\`、\`family\`、\`scale\` 与对应 \`deco/\` 文件；可直接用 \`deco/\` 单图实例化，也可用合并批次。

## 3. 同色系合并批次的两种接法

- **接法 A（推荐，批次最少）**：对 \`groups[]\` 中每个合并组，直接使用 \`batches/<batch>.png\` 作为一个精灵层，放在组的 order 槽位；组图已按成员坐标合成并裁剪，manifest 中 \`groups[].bounds\` 给出裁剪原点。一个家族 = 一个 Draw Call 批次。
- **接法 B（保留可动性）**：仍按 \`decorations[]\` 逐实例放置 \`deco/\` 图，但把同 \`family\` 的实例放进同一个排序/材质批次（同一纹理集或同一材质 + 顶点色），颜色已烘焙在 PNG 中，**不要做任何重新调色/量化**。
- 工具的颜色审计保证：合并前后每个装饰的像素色值计数完全一致（自查报告含 \`verifyGroupColors\` 结果）。

## 4. 40 格角色动画与第 37 格

- \`scene.json.frameAnimation\`：\`frames=40, fps=12\`；\`poseTable\` 给出每格每个部件相对基础偏移的 \`dx,dy\`（格）。
- 引擎可用该表做关键帧位移，或直接用部件 Rig + 同等走路循环（8 格循环）。
- **第 37 格特殊姿态**：\`char_xiaoou_left_arm\` 位移 \`dx=-3, dy=-1\`（左臂前摆压身体）。
- 渲染顺序必须满足：\`char_xiaoou_left_arm\` 在 \`char_xiaoou_body\` **之上**（order 更小）。工具复盘已验证：错误顺序下第 37 格左臂被身体遮挡产生跳变；修正顺序后叠第 36 格对比正常。

## 5. 粒子层接入

- 对 \`particles[]\` 每层创建一个粒子系统：数量 = \`density\`，发射范围半径 = \`spread\` 格（换算 ×2），速度倍率 = \`speed\`，颜色取 \`colors\`（均在色板内），形状按 \`shape\`。
- 预设运动模型可参考工具 \`src/core/particles.ts\`：firefly 漂移闪烁、ember 上升熄灭、snow/leaf/petal 下落摇摆、rain 快速下落、dust 横漂、sparkle 闪烁。
- 粒子层 order 见 layers 数组；默认萤火/余烬在角色之前（更靠前），花瓣在角色之后。

## 6. 验收对照（与工具内「验收清单」一致）

1. 三栏布局与 ECharts 画布正常，无控制台异常；
2. 色板 40 色、像素密度/相机规格与本文档一致；
3. 拖拽色板/块库可入画，每个装饰/粒子自动出现在图层列表；
4. 图层可拖拽/按钮调整顺序并即时影响画面；
5. 同色系可合并成组、显示合并徽章、批次计数下降、颜色审计通过；
6. 粒子密度/扩散滑杆实时生效；1200 装饰 + 8 粒子层下帧率流畅（数值见验收自查报告）；
7. 第 37 格左臂顺序故障可复现、叠图对比可见、拖层修复生效；
8. 导出包分层、命名规范、manifest 可被程序解析。

如接入手册与工具行为不一致，以 \`scene.json\` + 工具内验收清单实测结果为准，并回传问题给工具维护者。
`;
}

export function sceneJsonManifest(studioLike: {
  state: import('./types').ProjectState;
  batchCount: number;
  fps: number;
}, decoFileNames?: Record<string, string>): string {
  const { state } = studioLike;
  const layers = state.order.map((id, order) => {
    const l = state.layers[id];
    const base: Record<string, unknown> = { order, id, name: l?.name, kind: l?.kind, visible: l?.visible, opacity: l?.opacity };
    if (l?.kind === 'character') Object.assign(base, {
      spriteId: l.spriteId, exportFile: `layers/${l.exportName}.png`,
      anchorX: l.anchorX, anchorY: l.anchorY, offsetX: l.offsetX + 0, offsetY: l.offsetY,
    });
    if (l?.kind === 'background') Object.assign(base, { bg: l.bg, exportFile: `layers/${l.exportName}.png` });
    if (l?.kind === 'deco') {
      const d = state.decorations[l.decorationId];
      Object.assign(base, { decorationId: l.decorationId, exportFile: `deco/${decoFileNames?.[l.decorationId] ?? decoFileName(d, order)}`, x: d?.x, y: d?.y, scale: d?.scale, family: d?.family });
    }
    if (l?.kind === 'group') {
      const g = state.groups[l.id];
      Object.assign(base, { family: g?.family, memberLayerIds: g?.memberLayerIds, exportFile: `batches/${groupFileName(l.id, g?.family ?? 'neutral')}.png` });
    }
    if (l?.kind === 'particle') Object.assign(base, { preset: l.preset, density: l.density, spread: l.spread, speed: l.speed, colors: l.colors, shape: l.shape, cx: l.cx, cy: l.cy });
    return base;
  });
  const decorations = Object.values(state.decorations).map((d) => ({
    id: d.id, blockId: d.blockId, name: d.name, family: d.family, x: d.x, y: d.y, scale: d.scale, tint: d.tint ?? null,
  }));
  const groups = Object.values(state.groups).map((g) => ({
    id: g.id, name: g.name, family: g.family, memberLayerIds: g.memberLayerIds,
    batchFile: `batches/${groupFileName(g.id, g.family)}.png`,
    colorAudit: g.colorAudit,
  }));
  // 姿势表（40 格 × 5 部件）
  const poseTable: Record<number, Record<string, { dx: number; dy: number }>> = {};
  for (let f = 1; f <= FRAME_COUNT; f++) {
    // 延迟引用 frames（避免循环概念上无依赖，直接 import）
    poseTable[f] = poseTableOf(f);
  }
  return JSON.stringify({
    meta: {
      project: state.projectName,
      tool: 'Pixel Scene Studio',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      designWidth: 480, designHeight: 270, unit: 'cell(1 art pixel)',
      exportScale: 4, engineResolution: { w: 960, h: 540 }, pixelFilter: 'Point/Nearest',
      maxDecorations: 1200, maxParticleLayers: 8, bugFrame: BUG_FRAME,
    },
    palette: PALETTE,
    families: FAMILY_META,
    camera: state.camera,
    frameAnimation: { frames: FRAME_COUNT, fps: 12, bugFrame: BUG_FRAME, poseTable },
    layerOrderConvention: 'layers[].order 升序 = 面板自上而下 = 从前到后；渲染时逆序',
    armOrderRule: 'char_xiaoou_left_arm 必须排在 char_xiaoou_body 之前（order 更小 / 面板更靠上）',
    layers,
    decorations,
    groups,
    particles: state.order.map((id) => state.layers[id]).filter((l) => l?.kind === 'particle').map((l) => {
      const p = l as import('./types').ParticleLayer;
      return { ...p };
    }),
    runtime: { batchCount: studioLike.batchCount, fps: studioLike.fps },
  }, null, 2);
}

function familyIdOf(_f: (typeof FAMILY_META)[keyof typeof FAMILY_META]): string {
  // FAMILY_META 以 FamilyId 为键，反查 id
  const entry = Object.entries(FAMILY_META).find(([, v]) => v === _f);
  return entry?.[0] ?? '';
}

export function decoFileName(d: { blockId: string; id: string }, seq?: number): string {
  const n = String(seq ?? Math.abs(hashCode(d.id)) % 10000).padStart(4, '0');
  const block = d.blockId.replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
  return `deco_${block}_${n}_v01.png`;
}
export function groupFileName(groupId: string, family: string): string {
  return `batch_${family}_${groupId.replace(/[^a-z0-9]+/gi, '').slice(-6).toLowerCase()}_v01.png`;
}
function hashCode(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; }

function poseTableOf(f: number) {
  return poseForFrame(f);
}
