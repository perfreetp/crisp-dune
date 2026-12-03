// 后端全链路冒烟测试：node scripts/smoke.mjs
const BASE = 'http://localhost:8817';

function jar() {
  const cookies = new Map();
  return {
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    capture(res) {
      const sc = res.headers.getSetCookie?.() || [];
      for (const c of sc) {
        const [pair] = c.split(';');
        const idx = pair.indexOf('=');
        if (idx > 0) cookies.set(pair.slice(0, idx), pair.slice(idx + 1));
      }
    },
  };
}

async function req(j, method, p, body, raw) {
  const res = await fetch(BASE + p, {
    method,
    headers: {
      ...(j ? { Cookie: j.header() } : {}),
      ...(body && !raw ? { 'Content-Type': 'application/json' } : {}),
    },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  j?.capture(res);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name} ${extra}`); }
}

const worker = jar();
const staff = jar();
const resident = jar();

console.log('== 1. 三种身份登录 + 未登录拦截');
check('施工员登录', (await req(worker, 'POST', '/api/auth/login', { userId: 1 })).status === 200);
check('工作人员登录', (await req(staff, 'POST', '/api/auth/login', { userId: 3 })).status === 200);
check('居民登录', (await req(resident, 'POST', '/api/auth/login', { userId: 4 })).status === 200);
check('未登录建单被拒', (await req(null, 'POST', '/api/progress', {})).status === 401);
check('居民不能建单', (await req(resident, 'POST', '/api/progress', {})).status === 403);

console.log('== 2. 分片上传 + 幂等 + 断点续传');
const content = new Uint8Array(100000);
for (let i = 0; i < content.length; i++) content[i] = i % 251;
const chunkSize = 40960;
const init = (await req(worker, 'POST', '/api/uploads/init', {
  filename: 'test.bin', mime: 'application/octet-stream',
  totalSize: content.length, chunkSize, clientFileKey: `smoke-${process.pid}`,
})).data;
check('初始化上传会话', init.uploadId && init.totalChunks === 3, JSON.stringify(init));
// 只传前两片，模拟中途断网
for (let i = 0; i < 2; i++) {
  const r = await req(worker, 'POST', `${BASE}/api/uploads/${init.uploadId}/chunk/${i}`.replace(BASE, ''),
    content.slice(i * chunkSize, (i + 1) * chunkSize), true);
  check(`分片 ${i} 上传`, r.status === 200);
}
let st = (await req(worker, 'GET', `/api/uploads/${init.uploadId}/status`)).data;
check('断网后只收到 2 片', st.received.length === 2, JSON.stringify(st));
// 重新 init（刷新页面/应用重启）-> 服务端返回已收分片
const reInit = (await req(worker, 'POST', '/api/uploads/init', {
  filename: 'test.bin', mime: 'application/octet-stream',
  totalSize: content.length, chunkSize, clientFileKey: `smoke-${process.pid}`,
})).data;
check('重连后 init 返回断点', reInit.received.length === 2 && reInit.status === 'uploading', JSON.stringify(reInit));
// 重传第 0 片（幂等）+ 补传第 2 片
const retry = await req(worker, 'POST', `/api/uploads/${init.uploadId}/chunk/0`,
  content.slice(0, chunkSize), true);
check('重复分片幂等 ACK', retry.status === 200 && retry.data.received.length === 2);
const last = await req(worker, 'POST', `/api/uploads/${init.uploadId}/chunk/2`,
  content.slice(2 * chunkSize), true);
check('补传最后一片', last.status === 200 && last.data.received.length === 3);
const comp = (await req(worker, 'POST', `/api/uploads/${init.uploadId}/complete`)).data;
check('合并完成返回 photo', comp.photo?.url?.startsWith('/uploads/'), JSON.stringify(comp).slice(0, 120));
const photoId = comp.photo.id;

console.log('== 3. 施工员建单（待核验）');
const created = (await req(worker, 'POST', '/api/progress', {
  siteId: 2, processName: '烟雾测试工序', percent: 33,
  expectedFinishDate: '2026-12-25', photos: [{ photoId }],
})).data;
check('单据创建为 pending_verify', created.status === 'pending_verify' && created.photos?.length === 1, JSON.stringify(created).slice(0, 120));
const pid = created.id;

console.log('== 4. 核验前居民不可见');
const beforeList = (await req(resident, 'GET', '/api/progress?siteId=2')).data;
check('居民时间轴无此单据', !beforeList.items.some((x) => x.id === pid));

console.log('== 5. 工作人员核验通过 -> 通知 fan-out');
const verified = (await req(staff, 'POST', `/api/progress/${pid}/verify`, { action: 'approve' })).data;
check('状态变为 approved', verified.status === 'approved');
const notifs = (await req(resident, 'GET', '/api/notifications')).data;
const mine = notifs.items.find((n) => n.progress_id === pid);
check('订阅居民收到通知', !!mine && mine.process_name === '烟雾测试工序');
check('通知带变更摘要', mine?.change_summary?.includes('33%'));
const afterList = (await req(resident, 'GET', '/api/progress?siteId=2')).data;
check('核验后居民可见', afterList.items.some((x) => x.id === pid));

console.log('== 6. 点赞 / 提问 / 回复');
const like = (await req(resident, 'POST', `/api/progress/${pid}/like`)).data;
check('点赞成功', like.liked === true && like.likeCount >= 1);
const like2 = (await req(resident, 'POST', `/api/progress/${pid}/like`)).data;
check('再次点赞取消', like2.liked === false);
const q = (await req(resident, 'POST', `/api/progress/${pid}/questions`, { content: '什么时候完工？' })).data;
check('提问成功', q.id && q.answer === null);
const ans = (await req(staff, 'POST', `/api/questions/${q.id}/answer`, { answer: '预计本月25日完工。' })).data;
check('工作人员回复', ans.answer === '预计本月25日完工。');

console.log('== 7. 驳回流程');
const c2 = (await req(worker, 'POST', '/api/progress', {
  siteId: 3, processName: '待驳回工序', percent: 10,
  expectedFinishDate: '2026-12-30', photos: [{ photoId: comp.photo.id }],
})).data;
// 上一张照片已被关联，这里应报错 -> 先重新上传一张
check('已用照片不可重复关联', c2.error?.includes('已被使用') || c2.error?.includes('未完成上传'), JSON.stringify(c2).slice(0, 100));
const init2 = (await req(worker, 'POST', '/api/uploads/init', {
  filename: 't2.bin', mime: 'application/octet-stream',
  totalSize: content.length, chunkSize, clientFileKey: `smoke-${process.pid}-b`,
})).data;
for (let i = 0; i < init2.totalChunks; i++) {
  await req(worker, 'POST', `/api/uploads/${init2.uploadId}/chunk/${i}`,
    content.slice(i * chunkSize, (i + 1) * chunkSize), true);
}
const photo2 = (await req(worker, 'POST', `/api/uploads/${init2.uploadId}/complete`)).data.photo;
const c2b = (await req(worker, 'POST', '/api/progress', {
  siteId: 3, processName: '待驳回工序', percent: 10,
  expectedFinishDate: '2026-12-30', photos: [{ photoId: photo2.id }],
})).data;
const rej = (await req(staff, 'POST', `/api/progress/${c2b.id}/verify`, { action: 'reject', reason: '照片不清晰' })).data;
check('驳回带原因', rej.status === 'rejected' && rej.reject_reason === '照片不清晰');
const noReason = await req(staff, 'POST', `/api/progress/${c2b.id}/verify`, { action: 'reject' });
check('已驳回单据不可重复核验', noReason.status === 409);

console.log('== 8. 游标分页 & 权限');
const page1 = (await req(resident, 'GET', '/api/sites/1/progress'.replace('/sites/1', ''))).data;
check('分页结构正确', Array.isArray(page1.items) && 'hasMore' in page1 && 'nextCursor' in page1);
const todo = (await req(staff, 'GET', '/api/staff/todo')).data;
check('工作人员待办计数', typeof todo.pending === 'number' && typeof todo.unanswered === 'number');
const sub = await req(resident, 'POST', '/api/sites/2/unsubscribe');
check('居民可取消订阅', sub.data.subscribed === false);
await req(resident, 'POST', '/api/sites/2/subscribe');

console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
