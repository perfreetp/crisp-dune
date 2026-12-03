/**
 * 浏览器冒烟 + 交互验证（playwright-core 驱动本机 Chrome）。
 * 运行：npm run smoke （需先启动 npm run dev，或设置 SMOKE_URL 指向 preview）
 * 产物截图在 scripts/shots/。
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotDir = resolve(root, 'scripts/shots');
mkdirSync(shotDir, { recursive: true });

const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:5173/';
const CHROME =
  process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
});
// 同一浏览器上下文 = 同一用户配置/存储分区，等价于同一浏览器开两个标签页（BroadcastChannel 可互通）
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();

const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e && e.stack || e)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});

let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  :: ${extra}` : ''}`);
  if (!cond) failures++;
}

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('scene-studio-app top-bar .topbar', { timeout: 20000 });
  await page.waitForSelector('.stage-host canvas', { timeout: 20000 });
  await page.waitForSelector('.tl-host canvas', { timeout: 20000 });
  await sleep(1500);

  const info = await page.evaluate(() => {
    const s = window.__studio?.store;
    if (!s) return { hasStore: false };
    const st = s.state;
    return {
      hasStore: true,
      duration: st.loop.durationSec,
      fps: st.loop.fps,
      N: s.totalFrames,
      playing: s.playing,
      fireKeys: st.tracks['fire.brightness'].keys.length,
      ampKeys: st.tracks['flag.amplitude'].keys.length,
      phaseKeys: st.tracks['flag.phase'].keys.length,
      fire0: st.tracks['fire.brightness'].keys.find((k) => k.frame === 0)?.v,
      fireN: st.tracks['fire.brightness'].keys.find((k) => k.frame === 59)?.v,
      canvases: document.querySelectorAll('canvas').length,
      defined: ['scene-studio-app', 'top-bar', 'scene-panel', 'stage-view', 'timeline-editor', 'inspector-panel', 'export-dialog', 'slider-field'].map(
        (t) => [t, !!customElements.get(t)],
      ),
    };
  });
  console.log('INFO', JSON.stringify(info, null, 2));
  check('store 已暴露（dev 钩子）', info.hasStore === true);
  check('循环时长 2 秒', info.duration === 2, `got ${info.duration}`);
  check('帧率 30 / 60 帧', info.fps === 30 && info.N === 60, `fps=${info.fps} N=${info.N}`);
  check('三条轨道均有关键帧', info.fireKeys >= 10 && info.ampKeys >= 7 && info.phaseKeys >= 6,
    `fire=${info.fireKeys} amp=${info.ampKeys} phase=${info.phaseKeys}`);
  check('火光首尾帧幅度对齐(默认工程)', info.fire0 === info.fireN, `f0=${info.fire0} f59=${info.fireN}`);
  check('Konva 画布 ≥2（舞台+时间轴）', info.canvases >= 2, `canvases=${info.canvases}`);
  check('全部 Web Components 已注册', info.defined.every(([, ok]) => ok), JSON.stringify(info.defined));

  await page.screenshot({ path: resolve(shotDir, '01-default.png') });

  // 角色切换
  await page.click('[data-role="animator"]');
  await sleep(300);
  const role = await page.evaluate(() => window.__studio.store.role);
  check('角色切换为动效美术', role === 'animator', `role=${role}`);
  await page.screenshot({ path: resolve(shotDir, '02-animator.png') });

  // 选中火光 frame=12 关键帧 → 右侧检查器出现滑块
  await page.evaluate(() => {
    const s = window.__studio.store;
    const k = s.state.tracks['fire.brightness'].keys.find((x) => x.frame === 12);
    s.setSelection({ kind: 'keyframe', trackId: 'fire.brightness', keyId: k.id });
  });
  await page.waitForSelector('slider-field[data-key-value] input', { timeout: 5000 });
  await sleep(300);
  await page.screenshot({ path: resolve(shotDir, '03-key-selected.png') });

  // 通过检查器滑块把该帧幅度调到 30%
  const before = await page.evaluate(() => window.__studio.store.state.tracks['fire.brightness'].keys.find((k) => k.frame === 12).v);
  await page.locator('slider-field[data-key-value] input').evaluate((el) => {
    el.value = '30';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(300);
  const after = await page.evaluate(() => window.__studio.store.state.tracks['fire.brightness'].keys.find((k) => k.frame === 12).v);
  check('检查器滑块逐帧改幅度生效', Math.abs(after - 0.3) < 0.011, `before=${before} after=${after}`);

  // 全局快捷键：方向键步进（先把播放头放到已知帧）
  await page.evaluate(() => window.__studio.store.seek(10));
  await page.keyboard.press('ArrowRight');
  await sleep(150);
  const stepped = await page.evaluate(() => Math.round(window.__studio.store.playhead));
  check('→ 键逐帧步进（暂停并跳帧）', stepped === 11, `playhead=${stepped}`);

  // 打开导出弹窗 JSON
  await page.click('[data-top="export"]');
  await page.waitForSelector('.modal:not([hidden]) .export-pre', { timeout: 5000 });
  await sleep(400);
  const jsonText = await page.locator('.export-pre').textContent();
  check('导出 JSON 含轨道/状态机/循环', jsonText.includes('fire.brightness') && jsonText.includes('stateMachine') && jsonText.includes('"durationSec": 2'),
    `len=${jsonText.length}`);
  const jsonParsed = JSON.parse(jsonText);
  check('JSON 循环参数完整', jsonParsed.loop.totalFrames === 60 && jsonParsed.rhythm.cyclesPerLoop === 3 && jsonParsed.stateMachine.transitions.length >= 5);
  await page.screenshot({ path: resolve(shotDir, '04-export-json.png') });

  // 切到 Markdown 规范（弹窗内渲染预览，原始 Markdown 仍可复制/下载）
  await page.click('.modal-tab[data-tab="md"]');
  await sleep(250);
  const md = await page.locator('.md-body').textContent();
  const mdTables = await page.locator('.md-body table').count();
  check('Markdown 规范渲染含关键帧表/状态机/节奏', md.includes('动效规范') && md.includes('状态机') && md.includes('节奏匹配') && md.includes('首尾对齐') && mdTables >= 4,
    `len=${md.length} tables=${mdTables}`);
  await page.screenshot({ path: resolve(shotDir, '05-export-md.png') });
  await page.click('[data-dialog="close"]');
  await sleep(200);

  // 一键节奏模板
  await page.click('[data-rhythm="template"]');
  await sleep(600);
  const tpl = await page.evaluate(() => {
    const s = window.__studio.store;
    return {
      fire: s.state.tracks['fire.brightness'].keys.length,
      amp: s.state.tracks['flag.amplitude'].keys.length,
      phase: s.state.tracks['flag.phase'].keys.length,
      linked: s.state.rhythm.linked,
      fire0: s.state.tracks['fire.brightness'].keys.find((k) => k.frame === 0)?.v,
      fireN: s.state.tracks['fire.brightness'].keys.find((k) => k.frame === 59)?.v,
    };
  });
  check('节奏模板重建三轨道且首尾对齐', tpl.fire >= 6 && tpl.amp >= 6 && tpl.phase >= 6 && tpl.linked && tpl.fire0 === tpl.fireN,
    JSON.stringify(tpl));
  await page.screenshot({ path: resolve(shotDir, '06-rhythm-template.png') });

  // 舞台拖拽篝火（Konva 命中 + 坐标换算）
  const stageBox = await page.locator('.stage-host canvas').boundingBox();
  const ss = Math.min(stageBox.width / 960, stageBox.height / 540);
  const ox = (stageBox.width - 960 * ss) / 2;
  const oy = (stageBox.height - 540 * ss) / 2;
  const fx = stageBox.x + ox + 312 * ss;
  const fy = stageBox.y + oy + 470 * ss;
  await page.mouse.move(fx, fy);
  await sleep(100);
  await page.mouse.down();
  await page.mouse.move(fx + 70, fy - 40, { steps: 10 });
  await sleep(100);
  await page.mouse.up();
  await sleep(500);
  const firePos = await page.evaluate(() => {
    const o = window.__studio.store.state.scene.objects.fire;
    return { x: Math.round(o.x), y: Math.round(o.y) };
  });
  // 世界坐标经过缩放 s：屏幕位移 / s 才是设计坐标位移
  const expX = Math.round(312 + 70 / ss);
  const expY = Math.round(470 - 40 / ss);
  check('舞台拖拽篝火改变场景位置（关键帧锚点跟随）', Math.abs(firePos.x - expX) < 14 && Math.abs(firePos.y - expY) < 14,
    `fire=${JSON.stringify(firePos)} expected ~(${expX},${expY}) s=${ss.toFixed(3)}`);
  await page.screenshot({ path: resolve(shotDir, '07-stage-drag.png') });

  // 时间轴双击添加关键帧（选节奏模板后没有关键帧的第 25 帧）
  const tlBox = await page.locator('.tl-host canvas').boundingBox();
  const W = tlBox.width;
  const pxActual = (W - 36) / 60;
  const dblFrame = 25;
  const dblX = tlBox.x + 16 + dblFrame * pxActual;
  const dblY = tlBox.y + 30 + 82 + 38; // 旗帜幅度轨道（lane 1）中部
  const beforeCount = await page.evaluate(() => window.__studio.store.state.tracks['flag.amplitude'].keys.length);
  await page.mouse.dblclick(dblX, dblY);
  await sleep(400);
  const addedKey = await page.evaluate((fr) => {
    const k = window.__studio.store.state.tracks['flag.amplitude'].keys.find((x) => x.frame === fr);
    return k ? { frame: k.frame, v: Number(k.v.toFixed(3)) } : null;
  }, dblFrame);
  check('时间轴双击空白添加该帧关键帧', !!addedKey && addedKey.frame === dblFrame,
    `before=${beforeCount} added=${JSON.stringify(addedKey)} px=${pxActual.toFixed(1)}`);
  await page.screenshot({ path: resolve(shotDir, '08-timeline-add.png') });

  // 响应式窄屏
  await page.setViewportSize({ width: 1280, height: 820 });
  await sleep(700);
  await page.screenshot({ path: resolve(shotDir, '09-narrow.png') });

  // 协同：同一 context 开第二个页面（等价同一浏览器第二个标签页）
  const page2 = await context.newPage();
  const err2 = [];
  page2.on('pageerror', (e) => err2.push(String(e)));
  await page2.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page2.waitForSelector('.stage-host canvas', { timeout: 20000 });
  await sleep(2600);
  const peersOnPage1 = await page.evaluate(() => window.__studio.store.peers.length);
  const collabText = await page.locator('[data-top="collab-text"]').textContent();
  check('BroadcastChannel 双标签页协同发现', peersOnPage1 >= 1, `peers=${peersOnPage1} pill="${collabText}"`);

  // page2 切换角色 → presence 同步到 page1
  await page2.click('[data-role="lead"]');
  await sleep(2600);
  const peerRoles = await page.evaluate(() => window.__studio.store.peers.map((p) => p.role));
  check('协同 presence 角色同步（美术/主美互见）', peerRoles.includes('lead'), JSON.stringify(peerRoles));

  // page2 修改工程名 → 全量状态广播 → page1 实时应用（两人操作互相影响）
  await page2.evaluate(() => {
    window.__studio.store.updateProject('协同改名', (d) => {
      d.projectName = '双人协同 · 实时同步工程';
    });
  });
  await sleep(900);
  const syncedName = await page.evaluate(() => window.__studio.store.state.projectName);
  check('跨标签页工程状态实时同步', syncedName === '双人协同 · 实时同步工程', `name=${syncedName}`);
  await page2.screenshot({ path: resolve(shotDir, '10-collab-tab2.png') });
  check('第二个标签页无页面错误', err2.length === 0, err2.join(' | '));
  await page2.close();

  console.log('PAGE_ERRORS:', pageErrors.length ? pageErrors : 'none');
  console.log('CONSOLE_ERRORS:', consoleErrors.length ? consoleErrors.slice(0, 10) : 'none');
  if (pageErrors.length || consoleErrors.some((t) => !/Download the React DevTools|favicon/.test(t))) {
    failures++;
  }
} catch (e) {
  console.error('SMOKE EXCEPTION', e);
  failures++;
  await page.screenshot({ path: resolve(shotDir, '99-error.png') }).catch(() => {});
} finally {
  await browser.close();
}

console.log(failures === 0 ? '\nSMOKE OK' : `\nSMOKE FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
