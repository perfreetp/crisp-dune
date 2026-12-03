import type {
  ProjectState,
  ExportDocument,
  ExportTrack,
  ExportKeyframe,
  Track,
} from './types';
import { totalFramesOf } from './types';
import { sampleTrack, seamDelta } from './sampling';

/**
 * 导出器：
 *  - buildExportDocument()  关键帧说明 + 循环参数 + 节奏 + 状态机交接参数（JSON）
 *  - buildSpecMarkdown()    给主美的《场景环境动效规范》（Markdown，可直接存档/贴 wiki）
 */

const TOOL_NAME = '星火工坊 · 场景环境动效工具';
const TOOL_VERSION = '1.0.0';

export function buildExportDocument(p: ProjectState, exportedAt = new Date()): ExportDocument {
  const N = totalFramesOf(p.loop);
  const beatFrames = N / p.rhythm.beatsPerLoop;
  const cycleHz = p.rhythm.cyclesPerLoop / p.loop.durationSec;
  const bpm = (p.rhythm.beatsPerLoop / p.loop.durationSec) * 60;

  const tracks: ExportTrack[] = (Object.keys(p.tracks) as (keyof ProjectState['tracks'])[]).map(
    (id) => exportTrack(p.tracks[id], N, p.loop.fps, p.seamLinked),
  );

  const seamInfo = tracks.map((t) => {
    const delta = Number(seamDelta(p.tracks[t.id], N).toFixed(4));
    const eps = t.kind === 'phase' ? 0.5 : 0.02;
    return {
      trackId: t.id,
      seamDelta: delta,
      aligned: Math.abs(delta) < eps,
    };
  });

  return {
    meta: {
      tool: TOOL_NAME,
      toolVersion: TOOL_VERSION,
      projectName: p.projectName,
      exportedAt: exportedAt.toISOString(),
      schema: 1,
    },
    loop: {
      durationSec: p.loop.durationSec,
      fps: p.loop.fps,
      totalFrames: N,
      mode: 'repeat',
      seamAligned: seamInfo.every((s) => s.aligned),
    },
    rhythm: {
      cyclesPerLoop: p.rhythm.cyclesPerLoop,
      beatsPerLoop: p.rhythm.beatsPerLoop,
      beatFrames: Number(beatFrames.toFixed(2)),
      cycleHz: Number(cycleHz.toFixed(3)),
      bpm: Number(bpm.toFixed(1)),
      linked: p.rhythm.linked,
    },
    scene: {
      designSize: { width: 960, height: 540 },
      objects: p.scene.objects as unknown as Record<string, unknown>,
    },
    tracks,
    runtimeFormulas: {
      fireBrightness:
        'brightnessMul(frame) = sample(fire.brightness, frame)；火光视觉 = 基础光强 × (0.45 + 0.95*brightness)，并叠加 2 个高频正弦抖（频率取循环整数倍以保证循环）',
      flagAmplitude:
        'ampPx(frame) = 6 + sample(flag.amplitude, frame) * 40；旗面横向波位移 y(u,f) = ampPx * sin(2π*(cyclesPerLoop*f/N) + phaseRad(f) + u*spatialCycles*2π) * (0.15 + 0.85*u)（u=0 旗杆侧微动、u=1 旗梢最大）',
      flagPhase:
        'phaseRad(frame) = sample(flag.phase, frame) * π/180；相位关键帧驱动波峰沿旗面推进',
      rhythmLock:
        '火光闪烁与旗帜摆动共用 cyclesPerLoop 节奏时钟；两者每循环起伏次数相同，禁止各自使用独立频率',
      loopWrap: `帧域 [0, ${N - 1}]，播放到第 ${N - 1} 帧后回到第 0 帧；采样按循环区间插值，首尾关键帧幅度已对齐`,
    },
    stateMachine: {
      initialState: 'ENV_LOOP',
      states: [
        { id: 'BOOT', description: '场景加载 / 资源就绪，静态展示场景（火光与旗静止或淡入）' },
        { id: 'ENV_LOOP', description: '环境循环播放：火光闪烁 + 旗帜摆动，2 秒无缝循环' },
        { id: 'FIRE_BURST', description: '剧情/交互触发的火光增强（可选），从 ENV_LOOP 过渡进入' },
        { id: 'FLAG_GUST', description: '阵风事件：旗帜幅度短暂拉高后回落（可选）' },
        { id: 'PAUSED', description: '暂停 / 过场冻结' },
      ],
      transitions: [
        {
          from: 'BOOT',
          to: 'ENV_LOOP',
          durationMs: 400,
          easing: 'easeOutCubic',
          note: '场景淡入后启动循环；过渡期间把各轨道采样权重从静态值 lerp 到关键帧曲线',
        },
        {
          from: 'ENV_LOOP',
          to: 'FIRE_BURST',
          durationMs: 180,
          easing: 'easeOutQuad',
          note: '火光亮度乘区向 1.35 过渡；不要重置时间轴相位，保持循环时钟连续',
        },
        {
          from: 'FIRE_BURST',
          to: 'ENV_LOOP',
          durationMs: 450,
          easing: 'easeInOutCubic',
          note: '回落至导出的火光亮度曲线；结束点对齐循环内最近的节奏网格',
        },
        {
          from: 'ENV_LOOP',
          to: 'FLAG_GUST',
          durationMs: 250,
          easing: 'easeOutSine',
          note: '旗帜幅度包络临时 ×1.6，相位时钟不变',
        },
        {
          from: 'FLAG_GUST',
          to: 'ENV_LOOP',
          durationMs: 700,
          easing: 'easeInOutSine',
          note: '阵风衰减回基准幅度曲线，建议跨 1~2 个循环周期完成，避免跳变',
        },
        {
          from: 'ENV_LOOP',
          to: 'PAUSED',
          durationMs: 120,
          easing: 'linear',
          note: '冻结当前帧；恢复时从冻结帧继续，不要归零',
        },
      ],
    },
    handoff: {
      forProgrammer: [
        `循环时长 ${p.loop.durationSec}s @ ${p.loop.fps}fps = ${N} 帧；时间轴帧号与引擎帧一一对应，建议引擎以帧为单位驱动。`,
        '三条轨道均为关键帧曲线，按文档中的插值方式（smooth=Catmull-Rom / linear）采样；运行时每帧调用 sampleTrack 等价逻辑。',
        `节奏锁定 cyclesPerLoop=${p.rhythm.cyclesPerLoop}（${cycleHz.toFixed(2)}Hz 共用运动时钟）、节拍网格 ${p.rhythm.beatsPerLoop} 格/循环（网格密度 ${bpm.toFixed(0)} 格/分）；火光与旗帜必须共用此时钟。`,
        '循环接缝已做首尾幅度对齐；请勿在运行时对曲线做会破坏周期性的随机扰动，高频抖动物理量请使用循环整数倍频率。',
        '状态机过渡时长见 stateMachine.transitions，过渡用权重混合而非切换轨道；过渡结束后回到 ENV_LOOP 曲线。',
        '场景对象坐标为 960×540 设计坐标系下的锚点（对象原点/地面点），引擎按实际画布等比缩放。',
      ],
      forLeadArtist: [
        '场景布局：篝火位于左侧、战旗位于右侧，两者锚点坐标见 scene.objects；改动位置后动效关键帧随锚点自动跟随，无需重调。',
        '循环固定 2 秒；任何单帧幅度调整都应检查首尾帧一致（工具内“首尾对齐”按钮可一键处理）。',
        '火光与旗帜节奏共用 3 周期/循环的时钟：火光的明灭峰与旗帜的摆动峰在时间轴上按同一网格排布，不要把某一条调成明显更快/更慢。',
        '幅度建议控制在 0.2~1.0 区间：火光低于 0.3 会像熄灭，旗帜高于 0.95 会出现布料穿帮。',
        '后续美术微调直接在工具内改关键帧并重新导出本文件；程序以最新导出 JSON 为准挂状态机。',
      ],
    },
  };
}

function exportTrack(
  track: Track,
  N: number,
  fps: number,
  seamLinked: boolean,
): ExportTrack {
  const keys = [...track.keys].sort((a, b) => a.frame - b.frame);
  const keyframes: ExportKeyframe[] = keys.map((k) => {
    const base: ExportKeyframe = {
      frame: k.frame,
      timeSec: Number((k.frame / fps).toFixed(4)),
      value: Number(k.v.toFixed(4)),
    };
    if (track.kind === 'amp') base.percent = Math.round(k.v * 1000) / 10;
    if (track.kind === 'phase') base.phaseDeg = Math.round(k.v * 10) / 10;
    return base;
  });

  return {
    id: track.id,
    target: track.target,
    property: track.property,
    label: track.label,
    unit: track.unit,
    kind: track.kind,
    domain: { min: track.min, max: track.max },
    interpolation: track.interp,
    seamAligned: seamLinked,
    keyframes,
  };
}

/** 生成给主美的动效规范 Markdown */
export function buildSpecMarkdown(p: ProjectState): string {
  const doc = buildExportDocument(p);
  const N = doc.loop.totalFrames;
  const fire = p.scene.objects.fire;
  const flag = p.scene.objects.flag;

  const trackSection = (t: ExportTrack, desc: string): string => {
    const rows = t.keyframes
      .map((k) => {
        const val =
          t.id === 'flag.phase'
            ? `${k.phaseDeg ?? k.value}°`
            : `${k.percent ?? Math.round(k.value * 100)}%`;
        return `| ${k.frame} | ${k.timeSec.toFixed(2)}s | ${val} |`;
      })
      .join('\n');
    const seam = seamDelta(p.tracks[t.id], N);
    const eps = t.kind === 'phase' ? 0.5 : 0.02;
    const ok = Math.abs(seam) < eps;
    const seamText = t.kind === 'phase' ? `${seam.toFixed(1)}°` : seam.toFixed(3);
    return `### ${t.label}（\`${t.id}\`）

- 作用对象：${t.target === 'fire' ? '篝火' : '战旗'} · ${desc}
- 数值域：${t.domain.min} ~ ${t.domain.max}${t.unit === '%' ? '（归一化幅度，1 = 最大）' : '（角度，360°≡0° 循环）'}
- 插值：${t.interpolation === 'smooth' ? '平滑（Catmull-Rom）' : '线性'}
- 关键帧 ${t.keyframes.length} 个；循环接缝差值 \`${seamText}\` → ${
      ok ? '✅ 首尾对齐，循环不跳' : '⚠️ 未对齐，请点“首尾对齐”'
    }

| 帧 | 时间 | 数值 |
| --- | --- | --- |
${rows}
`;
  };

  const transitionRows = doc.stateMachine.transitions
    .map(
      (t) =>
        `| ${t.from} → ${t.to} | ${t.durationMs}ms | ${t.easing} | ${t.note} |`,
    )
    .join('\n');

  return `# 场景环境动效规范 · ${p.projectName}

> 由 **${TOOL_NAME}** 导出 · ${new Date().toLocaleString('zh-CN')}
> 本规范同时交付：动效美术（关键帧说明）、主美（场景与节奏规范）、程序（状态机过渡参数）。

## 1. 项目概览

| 项 | 规格 |
| --- | --- |
| 循环时长 | **${p.loop.durationSec} 秒**（主美定档） |
| 帧率 | ${p.loop.fps} fps |
| 总帧数 | **${N} 帧**（帧号 0 ~ ${N - 1}，循环回到 0） |
| 循环模式 | 无缝 Repeat |
| 设计坐标系 | 960 × 540（等比缩放适配实际引擎分辨率） |
| 节奏时钟 | 每循环 **${p.rhythm.cyclesPerLoop}** 个起伏周期（${doc.rhythm.cycleHz} Hz，火光与旗帜共用）；时间轴节拍网格 ${p.rhythm.beatsPerLoop} 格（每格 ${(p.loop.durationSec / p.rhythm.beatsPerLoop).toFixed(2)}s，网格密度 ${doc.rhythm.bpm.toFixed(0)} 格/分） |
| 节奏锁定 | ${p.rhythm.linked ? '✅ 火光与旗帜共用同一节奏时钟' : '⚠️ 未锁定'} |
| 首尾对齐 | ${doc.loop.seamAligned ? '✅ 三条轨道接缝均已对齐' : '⚠️ 存在未对齐轨道'} |

## 2. 场景布局（主美搭建）

| 对象 | 锚点坐标 (x, y) | 缩放 | 专属参数 |
| --- | --- | --- | --- |
| 🔥 篝火（fire） | (${fire.x}, ${fire.y}) | ${fire.scale} | 光晕半径 ${fire.glowRadius}，火焰缩放 ${fire.flameScale} |
| 🚩 战旗（flag） | (${flag.x}, ${flag.y}) | ${flag.scale} | 杆高 ${flag.poleHeight}，旗面 ${flag.width}×${flag.height}，空间波数 ${flag.spatialCycles} |

- 坐标原点为设计画布左上角，y 向下；锚点取对象地面/根部点。
- **联动规则**：动效关键帧只描述“相对锚点的运动/亮度”，不写死屏幕坐标。主美在舞台上拖动篝火或旗帜后，所有关键帧驱动的效果随锚点整体跟随，美术无需重新 K 帧。
- 场景层次：夜空 / 星月 / 远山 / 地面 → 篝火（光晕+火焰+火星）与战旗（旗杆+旗面+徽记）→ 选择框与播放头为编辑器辅助层，不进导出。

## 3. 动效关键帧说明（美术调校结果）

${trackSection(
  doc.tracks[0],
  '驱动火光整体亮度倍率，逐帧微调幅度让火焰忽明忽暗；高点对应火焰窜起，低点对应收缩。',
)}
${trackSection(
  doc.tracks[1],
  '驱动旗面摆动的横向位移幅度（0~1 映射 6~46px），幅度包络模拟阵风强弱。',
)}
${trackSection(
  doc.tracks[2],
  '驱动波浪相位（度），让波峰沿旗面从旗杆向旗梢推进，配合幅度得到自然飘摆。',
)}

## 4. 节奏匹配约定（火光 × 旗帜）

1. 两条动效共用 \`cyclesPerLoop = ${p.rhythm.cyclesPerLoop}\` 的循环时钟：火光亮度曲线的主要明灭峰与旗帜摆动的波峰在同一帧网格上。
2. 时间轴节拍线每 \`${Number(doc.rhythm.beatFrames.toFixed(2))}\` 帧一条（${p.rhythm.beatsPerLoop} 格/循环，蓝色实线为节拍网格、绿色虚线为首尾接缝）；关键帧应尽量落在节拍或半拍上。
3. 禁止给火光和旗帜设置独立循环频率；若需要更密的闪烁细节，用**循环整数倍**的高频抖动叠加在主曲线上，保证 2 秒接缝不跳。
4. 验收方法：播放预览时观察火光最亮时刻与旗帜摆到最大幅度时刻是否同拍；右侧「节奏匹配」面板的双节拍灯在共享网格上同闪，时钟显示共用 Hz。

## 5. 循环与首尾对齐

- 每条轨道第 0 帧与第 ${N - 1} 帧的幅度必须一致（工具中开启“首尾联动”后改一端自动镜像另一端，或点“首尾对齐”一键取均值）。
- 对齐后采样接缝差值应接近 0（上表已列出实测差值）。
- 程序侧播放到末帧后直接回到第 0 帧，不要做额外淡入淡出，以免破坏循环。

## 6. 程序接入：状态机与过渡时长

导出 JSON 的 \`stateMachine\` 字段给出可直接落地的状态与过渡。核心原则：

- 常态状态 \`ENV_LOOP\` 播放本规范的 2 秒循环曲线；所有事件状态（\`FIRE_BURST\` / \`FLAG_GUST\`）都是**临时权重混合**，不是替换时间轴。
- 过渡用权重 lerp，时长按下表；过渡期间保持循环时钟连续，不要 seek 归零。
- 过渡结束回到 \`ENV_LOOP\` 时，对齐到最近节奏网格，避免相位突变。

| 过渡 | 建议时长 | 缓动 | 说明 |
| --- | --- | --- | --- |
${transitionRows}

### 建议的运行时采样伪代码

\`\`\`ts
const N = 60; // durationSec * fps
function sample(track, frame) { /* 与工具 sampling.ts 相同：排序关键帧 + 区间插值 + 循环 wrap */ }
// 每帧（frame 为浮点，循环取模）：
const fireBright = sample(exportedTracks['fire.brightness'], frame);
const flagAmp    = sample(exportedTracks['flag.amplitude'], frame);
const flagPhase  = sample(exportedTracks['flag.phase'], frame) * Math.PI / 180;
const beatClock  = (frame / N) * Math.PI * 2 * ${p.rhythm.cyclesPerLoop};
// 状态机过渡权重 w ∈ [0,1]：最终值 = lerp(envLoopValue, eventValue, w)
\`\`\`

## 7. 协作流程与交接清单

**主美（场景）**
1. 在舞台上摆放篝火、旗帜位置，调整缩放与专属参数；定循环时长 2s、帧率 30fps。
2. 把工程交给动效美术（同一工具内两个标签页选择不同角色即可实时协同，或导出工程 JSON 交接）。
3. 美术调幅期间保持预览开启，位置/参数改动即时可见；收到导出规范后确认布局与节奏。

**动效美术（关键帧）**
1. 在时间轴火光轨道双击/加点，逐帧拖亮度幅度；旗帜轨道分别调幅度与相位。
2. 用“首尾对齐”保证循环不跳；用“节奏匹配”让火光与旗帜同速同拍。
3. 导出 \`scene-motion-keyframes.json\`（给程序，仓库样例见 \`exports/\`）与本规范 Markdown（给主美/归档，仓库样例见 \`docs/animation-spec.md\`）。

**程序**
1. 读取 JSON 的 \`loop\` / \`rhythm\` / \`tracks\` / \`runtimeFormulas\` 实现采样。
2. 按 \`stateMachine.transitions\` 配置状态机过渡时长与缓动。
3. 以本规范第 5 节做循环接缝验收。

---

*本规范中的全部数值均由工具当前工程状态自动生成；如后续关键帧有调整，请重新导出，以最新 JSON 与 Markdown 为准。*
`;
}

/** 触发浏览器下载 */
export function downloadText(filename: string, content: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
