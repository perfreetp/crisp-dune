<script>
import { onMount, onDestroy } from 'svelte';
import { get } from 'svelte/store';
import * as PIXI from 'pixi.js';
import {
  keyframes, easings, equip, currentFrame, playing, selectedKfId,
  onionSkin, showForce, heelShare, bottomKf, interpolatePose,
  updatePoseAngles, TOTAL_FRAMES,
} from './store';
import { computeSkeleton, solveHipIK, solveKneeDrag, ANKLE_X } from './pose';

const W = 440, H = 480, GROUND = 420, OX = 210;
const C = {
  legL: 0xe8eef7, legR: 0x7a8699, torso: 0xcdd7e4, ghost: 0x8a93a5,
  hip: 0x5fd0a5, knee: 0xffb454, ankle: 0x6fb7ff,
  bar: 0xd9dee8,
  force: 0xffd75e, warn: 0xff7a59, ground: 0x3a4356, rack: 0x2c3444,
};

let el, app, g;
let labels = {};
let handles = {};
let drag = null;

const toPx = (p) => ({ x: OX + p.x, y: GROUND - p.y });

onMount(() => {
  app = new PIXI.Application({ width: W, height: H, background: 0x11151c, antialias: true });
  el.appendChild(app.view);
  g = new PIXI.Graphics();
  app.stage.addChild(g);

  const mkLabel = (fill = 0xdde5f0, size = 11) => {
    const t = new PIXI.Text('', {
      fontFamily: 'Segoe UI, Microsoft YaHei, sans-serif', fontSize: size, fill,
    });
    t.visible = false;
    app.stage.addChild(t);
    return t;
  };
  for (const k of ['hipL','kneeL','ankleL','hipR','kneeR','ankleR',
                   'heelPct','forePct','grf','frameInfo','barInfo','ghostTag','cue']) {
    labels[k] = mkLabel(k.endsWith('R') ? 0x8a93a5 : 0xdde5f0, k === 'cue' ? 12 : 11);
  }

  for (const key of ['kneeL', 'kneeR', 'hip']) {
    const h = new PIXI.Graphics();
    h.eventMode = 'static';
    h.cursor = 'pointer';
    h.on('pointerdown', () => startDrag(key));
    app.stage.addChild(h);
    handles[key] = h;
  }
  app.stage.eventMode = 'static';
  app.stage.hitArea = app.screen;
  app.stage.on('pointermove', onMove);
  app.stage.on('pointerup', () => (drag = null));
  app.stage.on('pointerupoutside', () => (drag = null));

  app.ticker.add(draw);
});

onDestroy(() => { if (app) app.destroy(true, { children: true }); });

function startDrag(key) {
  const kf = get(keyframes).find((k) => k.id === get(selectedKfId));
  if (!kf) return;
  playing.set(false);
  currentFrame.set(kf.frame); // 编辑始终落在关键帧上
  drag = { key };
}

function onMove(e) {
  if (!drag) return;
  const kf = get(keyframes).find((k) => k.id === get(selectedKfId));
  if (!kf) return;
  const mx = e.global.x - OX;
  const my = GROUND - e.global.y;
  const skel = computeSkeleton(kf.pose);
  if (drag.key === 'hip') {
    const rL = solveHipIK(ANKLE_X.L, mx, my, skel.torsoDir);
    const rR = solveHipIK(ANKLE_X.R, mx, my, skel.torsoDir);
    updatePoseAngles(kf.id, {
      ankleL: rL.ankleAngle, kneeL: rL.kneeAngle, hipL: rL.hipAngle,
      ankleR: rR.ankleAngle, kneeR: rR.kneeAngle, hipR: rR.hipAngle,
    });
  } else if (drag.key === 'kneeL') {
    const r = solveKneeDrag(ANKLE_X.L, skel.L.hip, mx, my);
    updatePoseAngles(kf.id, { ankleL: r.ankleAngle, kneeL: r.kneeAngle });
  } else if (drag.key === 'kneeR') {
    const r = solveKneeDrag(ANKLE_X.R, skel.R.hip, mx, my);
    updatePoseAngles(kf.id, { ankleR: r.ankleAngle, kneeR: r.kneeAngle });
  }
}

function arc(g2, x, y, r, dirA, dirB, color) {
  const D2R = Math.PI / 180;
  let a1 = -dirA * D2R, a2 = -dirB * D2R;
  const s = Math.min(a1, a2), en = Math.max(a1, a2);
  g2.lineStyle(1.5, color, 0.9);
  g2.arc(x, y, r, s, en, false);
}

function drawLeg(g2, fk, color, width, alpha) {
  const a = toPx(fk.ankle), k = toPx(fk.knee), h = toPx(fk.hip);
  g2.lineStyle(4, color, alpha); // 脚
  g2.moveTo(a.x - 10, GROUND - 2).lineTo(a.x + 26, GROUND - 2);
  g2.lineStyle(width, color, alpha); // 小腿 + 大腿
  g2.moveTo(a.x, a.y).lineTo(k.x, k.y).lineTo(h.x, h.y);
}

function drawSkeleton(g2, pose, alpha, ghost = false) {
  const skel = computeSkeleton(pose);
  const wL = ghost ? 3 : 6, wT = ghost ? 4 : 8;
  drawLeg(g2, skel.R, C.legR, wL, ghost ? alpha : alpha * 0.85);
  drawLeg(g2, skel.L, ghost ? C.ghost : C.legL, wL, alpha);
  const h = toPx(skel.hip), s = toPx(skel.shoulder), hd = toPx(skel.head);
  g2.lineStyle(wT, ghost ? C.ghost : C.torso, alpha);
  g2.moveTo(h.x, h.y).lineTo(s.x, s.y);
  g2.lineStyle(0);
  g2.beginFill(ghost ? C.ghost : C.torso, alpha);
  g2.drawCircle(hd.x, hd.y, 13);
  g2.endFill();
  return skel;
}

function jointDots(g2, skel, alpha) {
  const pts = [
    [skel.L.hip, C.hip], [skel.L.knee, C.knee], [skel.L.ankle, C.ankle],
  ];
  for (const [p, c] of pts) {
    const q = toPx(p);
    g2.lineStyle(1.5, 0x11151c, alpha);
    g2.beginFill(c, alpha);
    g2.drawCircle(q.x, q.y, 4.5);
    g2.endFill();
  }
}

function setLabel(t, text, x, y, visible = true, fill) {
  t.text = text;
  t.x = x; t.y = y;
  t.visible = visible;
  if (fill !== undefined) t.style.fill = fill;
}

function draw() {
  const kfs = get(keyframes);
  const eas = get(easings);
  const f = get(currentFrame);
  const eq = get(equip);
  const pose = interpolatePose(kfs, eas, f);
  const skel = computeSkeleton(pose);
  const selKf = kfs.find((k) => k.id === get(selectedKfId));
  const onKf = selKf && Math.abs(f - selKf.frame) < 0.5;

  g.clear();

  // 地面
  g.lineStyle(2, C.ground);
  g.moveTo(16, GROUND).lineTo(W - 16, GROUND);
  for (let x = 24; x < W - 24; x += 18) {
    g.lineStyle(1, C.ground, 0.5);
    g.moveTo(x, GROUND).lineTo(x - 6, GROUND + 7);
  }

  // 杠铃:位移区间内跟随肩部,区间外停在区间端点姿态的高度(静止)
  const barFrame = Math.min(eq.end, Math.max(eq.start, f));
  const barPose = interpolatePose(kfs, eas, barFrame);
  const barSkel = computeSkeleton(barPose);
  const barY = GROUND - (barSkel.shoulder.y + 6);
  const inRange = f >= eq.start && f <= eq.end;
  // 龙门架/导轨
  g.lineStyle(3, C.rack);
  g.moveTo(OX - 92, GROUND).lineTo(OX - 92, 60);
  g.moveTo(OX + 92, GROUND).lineTo(OX + 92, 60);
  // 杠 + 铃片
  g.lineStyle(5, C.bar, inRange ? 1 : 0.55);
  g.moveTo(OX - 92, barY).lineTo(OX + 92, barY);
  for (const sx of [OX - 86, OX + 86]) {
    g.lineStyle(2, 0x11151c, inRange ? 1 : 0.55);
    g.beginFill(0x5a6791, inRange ? 1 : 0.55);
    g.drawCircle(sx, barY, 22);
    g.endFill();
    g.beginFill(0x3d4763, inRange ? 1 : 0.55);
    g.drawCircle(sx, barY, 12);
    g.endFill();
  }
  setLabel(labels.barInfo, inRange ? '杠铃 · 位移中' : '杠铃 · 静止(区间外)', OX + 100, barY - 8, true,
    inRange ? 0xdde5f0 : 0x6b7488);

  // 叠影:上一关键帧
  if (get(onionSkin) && selKf) {
    const idx = kfs.findIndex((k) => k.id === selKf.id);
    if (idx > 0) {
      const prev = kfs[idx - 1];
      drawSkeleton(g, prev.pose, 0.3, true);
      setLabel(labels.ghostTag, `叠影 · 上一关键帧「${prev.name}」帧${prev.frame}`, 16, 14, true, 0x8a93a5);
    } else {
      labels.ghostTag.visible = false;
    }
  } else {
    labels.ghostTag.visible = false;
  }

  // 当前骨架
  drawSkeleton(g, pose, 1);
  jointDots(g, skel, 1);

  // 关节角度弧 + 标注(左腿亮、右腿灰,差异≥5° 橙警)
  const D = (a, b) => Math.abs(a - b);
  const pairs = [
    ['hip', '髋', skel.hip, skel.L.thighDir + 180, skel.torsoDir, pose.hipL, pose.hipR, -78, -8],
    ['knee', '膝', skel.L.knee, skel.L.shinDir + 180, skel.L.thighDir, pose.kneeL, pose.kneeR, 26, -14],
    ['ankle', '踝', skel.L.ankle, 0, skel.L.shinDir, pose.ankleL, pose.ankleR, 30, 6],
  ];
  const arcR = { hip: 20, knee: 16, ankle: 13 };
  for (const [key, name, joint, dA, dB, vL, vR, lx, ly] of pairs) {
    const j = toPx(joint);
    arc(g, j.x, j.y, arcR[key], dA, dB, C[key]);
    const warn = D(vL, vR) >= 5;
    setLabel(labels[key + 'L'], `${name} ${Math.round(vL)}°`, j.x + lx, j.y + ly, true,
      warn ? C.warn : 0xdde5f0);
    if (D(vL, vR) >= 1) {
      setLabel(labels[key + 'R'], `右${Math.round(vR)}° Δ${Math.round(vL - vR)}°`,
        j.x + lx, j.y + ly + 14, true, warn ? C.warn : 0x8a93a5);
    } else {
      labels[key + 'R'].visible = false;
    }
  }

  // 底部接触受力
  const bf = get(bottomKf);
  const share = get(heelShare);
  const dBottom = Math.abs(f - bf.frame);
  if (get(showForce) && dBottom <= 8) {
    const alpha = (1 - dBottom / 8) * 0.95;
    const ax = OX + ANKLE_X.L;
    // 后跟 / 前掌压力区
    g.lineStyle(0);
    g.beginFill(C.force, alpha * 0.55);
    g.drawEllipse(ax - 6, GROUND - 3, 8 + 14 * share, 5);
    g.endFill();
    g.beginFill(0xffa75e, alpha * 0.55);
    g.drawEllipse(ax + 20, GROUND - 3, 8 + 14 * (1 - share), 5);
    g.endFill();
    // 地面反作用力箭头
    const gx = ax + 6;
    g.lineStyle(3, C.force, alpha);
    g.moveTo(gx, GROUND - 2).lineTo(gx, GROUND - 58);
    g.moveTo(gx - 6, GROUND - 48).lineTo(gx, GROUND - 60).lineTo(gx + 6, GROUND - 48);
    setLabel(labels.grf, 'GRF', gx + 10, GROUND - 56, true, C.force);
    labels.grf.alpha = alpha;
    setLabel(labels.heelPct, `后跟 ${Math.round(share * 100)}%`, ax - 46, GROUND + 12, true, C.force);
    labels.heelPct.alpha = alpha;
    setLabel(labels.forePct, `前掌 ${Math.round((1 - share) * 100)}%`, ax + 4, GROUND + 26, true, 0xffa75e);
    labels.forePct.alpha = alpha;
  } else {
    labels.grf.visible = labels.heelPct.visible = labels.forePct.visible = false;
  }

  // 拖拽手柄(仅在选中关键帧所在帧显示)
  const handleDefs = [
    ['hip', skel.hip, C.hip],
    ['kneeL', skel.L.knee, C.knee],
    ['kneeR', skel.R.knee, 0x8f9bb0],
  ];
  for (const [key, p, color] of handleDefs) {
    const h = handles[key];
    h.clear();
    if (onKf) {
      const q = toPx(p);
      h.lineStyle(2, 0x11151c, 0.9);
      h.beginFill(color, 0.95);
      h.drawCircle(0, 0, 8);
      h.endFill();
      h.x = q.x; h.y = q.y;
      h.visible = true;
    } else {
      h.visible = false;
    }
  }

  // 帧信息 + 要领
  const segIdx = kfs.findIndex((k, i) => i < kfs.length - 1 && f >= k.frame && f <= kfs[i + 1].frame);
  const segName = segIdx >= 0 ? ['下蹲', '底部', '起身'][segIdx] : '';
  setLabel(labels.frameInfo, `帧 ${Math.round(f)} / ${TOTAL_FRAMES}   ${segName}`, 16, H - 26, true, 0x9fb0c8);
  if (onKf && selKf.cue) {
    setLabel(labels.cue, `要领 · ${selKf.cue}`, 16, 32, true, 0x9fb0c8);
  } else {
    labels.cue.visible = false;
  }
}
</script>

<div class="stage" bind:this={el}></div>

<style>
  .stage {
    width: 440px;
    height: 480px;
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 4px 24px rgba(0, 0, 0, 0.45);
  }
</style>
