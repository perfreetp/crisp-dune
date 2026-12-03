// 二维侧视姿态运动学:髋/膝/踝三关节角度 ↔ 关节坐标
// 数学坐标系:x 向右(人体面向右),y 向上,地面 y=0。角度单位:度。

export const LIMB = { shin: 62, thigh: 66, torso: 74, head: 15 };
export const ANKLE_X = { L: 14, R: -4 }; // 左右脚踝落点(相对原点)

const D2R = Math.PI / 180;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * 单腿正解。
 * ankleAngle: 脚掌(水平向前)与小腿的夹角,站立约 88°,深蹲底部约 65~70°
 * kneeAngle:  大腿与小腿的夹角,站立约 176°,深蹲底部约 70°
 * hipAngle:   躯干与大腿的夹角,站立约 172°,深蹲底部约 50~60°
 */
export function legFK(ankleX, ankleAngle, kneeAngle, hipAngle) {
  const shinDir = ankleAngle; // 小腿方向(相对水平)
  const knee = {
    x: ankleX + LIMB.shin * Math.cos(shinDir * D2R),
    y: LIMB.shin * Math.sin(shinDir * D2R),
  };
  const thighDir = shinDir + (180 - kneeAngle); // 大腿方向(膝→髋)
  const hip = {
    x: knee.x + LIMB.thigh * Math.cos(thighDir * D2R),
    y: knee.y + LIMB.thigh * Math.sin(thighDir * D2R),
  };
  const torsoDir = thighDir - (180 - hipAngle); // 躯干方向(髋→肩)
  return { ankle: { x: ankleX, y: 0 }, knee, hip, shinDir, thighDir, torsoDir };
}

/** 全身骨架:双腿 + 共享躯干/肩/头 */
export function computeSkeleton(pose) {
  const L = legFK(ANKLE_X.L, pose.ankleL, pose.kneeL, pose.hipL);
  const R = legFK(ANKLE_X.R, pose.ankleR, pose.kneeR, pose.hipR);
  const hip = { x: (L.hip.x + R.hip.x) / 2, y: (L.hip.y + R.hip.y) / 2 };
  const torsoDir = (L.torsoDir + R.torsoDir) / 2;
  const shoulder = {
    x: hip.x + LIMB.torso * Math.cos(torsoDir * D2R),
    y: hip.y + LIMB.torso * Math.sin(torsoDir * D2R),
  };
  const head = {
    x: shoulder.x + 22 * Math.cos(torsoDir * D2R),
    y: shoulder.y + 22 * Math.sin(torsoDir * D2R),
  };
  return { L, R, hip, torsoDir, shoulder, head };
}

export function lerpPose(a, b, t) {
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

/** 拖动髋部:以脚踝为定点、保持躯干朝向,对单腿做双连杆逆解 */
export function solveHipIK(ankleX, tx, ty, torsoDir) {
  const { shin: L1, thigh: L2 } = LIMB;
  const dx = tx - ankleX;
  const dy = ty;
  let d = Math.hypot(dx, dy);
  d = clamp(d, Math.abs(L1 - L2) + 4, L1 + L2 - 2);
  const phi = Math.atan2(dy, dx);
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const a = Math.acos(cosA);
  const shinDir = (phi - a) / D2R; // 膝盖朝前(+x)弯曲
  const ankleAngle = clamp(shinDir, 55, 95);
  const cosB = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const kneeAngle = Math.acos(cosB) / D2R; // 膝处内夹角
  const thighDir = shinDir + (180 - kneeAngle);
  const hipAngle = clamp(180 - (thighDir - torsoDir), 25, 178);
  return { ankleAngle, kneeAngle, hipAngle };
}

/** 拖动膝盖:重解踝角(小腿朝向)与膝角,髋部位置保持不变 */
export function solveKneeDrag(ankleX, hip, tx, ty) {
  const shinDir = clamp(Math.atan2(ty, tx - ankleX) / D2R, 55, 95);
  const knee = {
    x: ankleX + LIMB.shin * Math.cos(shinDir * D2R),
    y: LIMB.shin * Math.sin(shinDir * D2R),
  };
  const thighDir = Math.atan2(hip.y - knee.y, hip.x - knee.x) / D2R;
  const kneeAngle = clamp(180 - (thighDir - shinDir), 40, 178);
  return { ankleAngle: shinDir, kneeAngle };
}
