// 导出评审用「动作节奏说明」
import { cubicBezier } from './easing.js';

const fmt = (v) => `${Math.round(v)}°`;

function poseLine(pose) {
  return `髋 左${fmt(pose.hipL)}/右${fmt(pose.hipR)}` +
    ` · 膝 左${fmt(pose.kneeL)}/右${fmt(pose.kneeR)}` +
    ` · 踝 左${fmt(pose.ankleL)}/右${fmt(pose.ankleR)}`;
}

function bezierName(e) {
  return `cubic-bezier(${e.x1.toFixed(2)}, ${e.y1.toFixed(2)}, ${e.x2.toFixed(2)}, ${e.y2.toFixed(2)})`;
}

export function buildMarkdown({ kfs, segs, eas, eq, heelShare, totalFrames, fps }) {
  const dur = (frames) => `${(frames / fps).toFixed(2)}s`;
  const lines = [];
  lines.push('# 深蹲动作节奏说明(评审用)');
  lines.push('');
  lines.push(`- 总帧数:${totalFrames} @ ${fps}fps(全程 ${dur(totalFrames)})`);
  lines.push(`- 导出时间:${new Date().toLocaleString('zh-CN')}`);
  lines.push('');
  lines.push('## 一、阶段划分与节奏');
  lines.push('');
  lines.push('| 阶段 | 帧区间 | 时长 | 关键姿态(末帧) | 动作要领 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const s of segs) {
    lines.push(
      `| ${s.name} | ${s.a.frame} → ${s.b.frame} | ${dur(s.b.frame - s.a.frame)} | ${poseLine(s.b.pose)} | ${s.b.cue || ''} |`
    );
  }
  lines.push('');
  lines.push('## 二、器械运动区间(杠铃/配重)');
  lines.push('');
  lines.push(`- 位移区间:帧 ${eq.start} → 帧 ${eq.end}(持续 ${dur(eq.end - eq.start)})`);
  lines.push(`- 起点绑定:${eq.bindStart ? `关键帧「${kfs.find((k) => k.id === eq.bindStart)?.name}」(帧 ${eq.start})` : '未绑定'}`);
  lines.push(`- 终点绑定:${eq.bindEnd ? `关键帧「${kfs.find((k) => k.id === eq.bindEnd)?.name}」(帧 ${eq.end})` : '未绑定'}`);
  lines.push('- 区间外杠铃保持静止(架支撑),区间内杠铃位移与姿态插值同步。');
  lines.push('');
  lines.push('## 三、段间缓动曲线');
  lines.push('');
  segs.forEach((s, i) => {
    if (eas[i]) lines.push(`- ${s.name}(帧 ${s.a.frame}→${s.b.frame}):${bezierName(eas[i])}`);
  });
  lines.push('');
  lines.push('## 四、底部接触受力');
  lines.push('');
  const bottom = kfs.reduce((m, x) => (x.pose.hipL < m.pose.hipL ? x : m), kfs[0]);
  lines.push(`- 底部帧:第 ${bottom.frame} 帧「${bottom.name}」`);
  lines.push(`- 脚掌受力:后跟 ${Math.round(heelShare * 100)}% / 前掌 ${Math.round((1 - heelShare) * 100)}%(重心保持足中偏后跟)`);
  lines.push('');
  lines.push('## 五、关键帧清单');
  lines.push('');
  for (const k of kfs) {
    lines.push(`- 帧 ${k.frame}「${k.name}」:${poseLine(k.pose)}${k.cue ? ` — ${k.cue}` : ''}`);
  }
  lines.push('');
  return lines.join('\n');
}

export function buildJSON({ kfs, segs, eas, eq, heelShare, totalFrames, fps }) {
  return JSON.stringify(
    {
      meta: { totalFrames, fps, exportedAt: new Date().toISOString() },
      keyframes: kfs,
      segments: segs.map((s, i) => ({
        name: s.name,
        from: s.a.frame,
        to: s.b.frame,
        easing: eas[i] || null,
      })),
      equipRange: eq,
      bottomForce: { heelShare, foreShare: 1 - heelShare },
    },
    null,
    2
  );
}

export function download(filename, text, type = 'text/markdown;charset=utf-8') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
