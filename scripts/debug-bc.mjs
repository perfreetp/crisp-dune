import { chromium } from 'playwright-core';

const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:5175/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
const a = await ctx.newPage();
const b = await ctx.newPage();
await a.goto(BASE, { waitUntil: 'domcontentloaded' });
await b.goto(BASE, { waitUntil: 'domcontentloaded' });
await a.waitForSelector('.stage-host canvas');
await b.waitForSelector('.stage-host canvas');
await new Promise((r) => setTimeout(r, 2500));

const result = await a.evaluate(async () => {
  const got = [];
  const ch = new BroadcastChannel('debug-bc');
  ch.onmessage = (e) => got.push(e.data);
  await new Promise((r) => setTimeout(r, 300));
  window.__debugPost = () => ch.postMessage({ hello: 'from-A', t: Date.now() });
  return { bcSupported: typeof BroadcastChannel !== 'undefined', storePeers: window.__studio?.store?.peers?.length, gotBefore: got };
});
console.log('A state:', JSON.stringify(result));

await b.evaluate(() => {
  const ch = new BroadcastChannel('debug-bc');
  ch.onmessage = (e) => { window.__debugGot = e.data; };
  setTimeout(() => ch.postMessage({ hello: 'from-B' }), 200);
});
await a.evaluate(() => window.__debugPost());
await new Promise((r) => setTimeout(r, 1200));

const aGot = await a.evaluate(() => window.__debugGot);
const bGot = await b.evaluate(() => window.__debugGot);
const peersA = await a.evaluate(() => window.__studio.store.peers.map((p) => ({ from: p.peerId.slice(0, 6), role: p.role, label: p.label })));
const peersB = await b.evaluate(() => window.__studio.store.peers.map((p) => ({ from: p.peerId.slice(0, 6), role: p.role, label: p.label })));
console.log('A received debug:', JSON.stringify(aGot));
console.log('B received debug:', JSON.stringify(bGot));
console.log('A store peers:', JSON.stringify(peersA));
console.log('B store peers:', JSON.stringify(peersB));

await browser.close();
