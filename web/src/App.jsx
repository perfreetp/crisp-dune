import { useEffect, useState } from 'react';
import { useAuth } from './state/AuthContext.jsx';
import { useRouter } from './state/router.jsx';
import { ROLE_TEXT } from './lib/format.js';
import { api } from './lib/api.js';
import WorkerPage from './pages/WorkerPage.jsx';
import StaffPage from './pages/StaffPage.jsx';
import ResidentPage from './pages/ResidentPage.jsx';
import SiteTimelinePage from './pages/SiteTimelinePage.jsx';
import OutboxPanel from './components/OutboxPanel.jsx';

const ROLE_DESC = {
  worker: '按工地面貌填报工序进度，上传现场照片，离线可填、联网补发。',
  staff: '核验施工员提交的进度单据，通过后向订阅居民发布通知，并回复居民提问。',
  resident: '订阅工地、浏览进度时间轴、接收核验通知，可点赞与提问。',
};

function LoginPage() {
  const { login } = useAuth();
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/auth/users')
      .then(setUsers)
      .catch(() => setError('无法连接本地接口服务，请确认后端已启动（端口 8817）'));
  }, []);

  return (
    <div className="page" style={{ maxWidth: 560 }}>
      <div style={{ textAlign: 'center', margin: '24px 0 20px' }}>
        <div style={{ fontSize: 40 }}>🏗️</div>
        <h1 style={{ marginBottom: 6 }}>社区改造进度播报</h1>
        <p className="muted">填报 · 核验 · 居民播报，支持离线浏览与断网续传</p>
      </div>
      {error && <div className="card" style={{ color: 'var(--red)' }}>{error}</div>}
      <div className="stack">
        {['worker', 'staff', 'resident'].map((role) => {
          const list = users.filter((u) => u.role === role);
          return (
            <div key={role}>
              <div className="muted" style={{ margin: '6px 2px', fontWeight: 700 }}>
                {ROLE_TEXT[role]}
              </div>
              {list.map((u) => (
                <button
                  key={u.id}
                  className={`role-card ${selected === u.id ? 'active' : ''}`}
                  style={{ marginBottom: 8 }}
                  onClick={() => setSelected(u.id)}
                >
                  <h3>{u.name}</h3>
                  <p>{ROLE_DESC[role]}</p>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <button
        className="btn-primary"
        style={{ width: '100%', marginTop: 12, padding: '13px' }}
        disabled={!selected}
        onClick={async () => {
          try {
            await login(selected);
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        以所选身份进入
      </button>
      <p className="muted" style={{ textAlign: 'center', marginTop: 14 }}>
        演示账号无需密码；登录态保存在本机 IndexedDB，离线仍可进入
      </p>
    </div>
  );
}

const TABS = {
  worker: [
    { hash: '#/worker', label: '进度更新', ico: '📝' },
    { hash: '#/worker/queue', label: '待补发', ico: '📤' },
    { hash: '#/worker/sites', label: '我的工地', ico: '🏗️' },
  ],
  staff: [
    { hash: '#/staff', label: '核验发布', ico: '✅' },
    { hash: '#/staff/questions', label: '居民提问', ico: '💬' },
    { hash: '#/staff/sites', label: '工地总览', ico: '🏗️' },
  ],
  resident: [
    { hash: '#/resident', label: '进度时间轴', ico: '🏘️' },
    { hash: '#/resident/notifications', label: '通知', ico: '🔔' },
    { hash: '#/resident/subscriptions', label: '我的订阅', ico: '⭐' },
  ],
};

function Shell() {
  const { user, online, logout } = useAuth();
  const { pathname, navigate } = useRouter();
  const tabs = TABS[user.role];

  let page;
  if (pathname.startsWith('/site/')) {
    const siteId = Number(pathname.split('/')[2]);
    page = <SiteTimelinePage siteId={siteId} />;
  } else if (user.role === 'worker') {
    if (pathname.startsWith('/worker/queue')) page = <OutboxPanel role="worker" />;
    else if (pathname.startsWith('/worker/sites')) page = <SiteListPage role="worker" />;
    else page = <WorkerPage />;
  } else if (user.role === 'staff') {
    if (pathname.startsWith('/staff/questions')) page = <StaffPage tab="questions" />;
    else if (pathname.startsWith('/staff/sites')) page = <SiteListPage role="staff" />;
    else page = <StaffPage tab="verify" />;
  } else {
    if (pathname.startsWith('/resident/notifications')) page = <ResidentPage tab="notifications" />;
    else if (pathname.startsWith('/resident/subscriptions')) page = <ResidentPage tab="subscriptions" />;
    else page = <ResidentPage tab="timeline" />;
  }

  return (
    <>
      {!online && (
        <div className="network-banner">
          📵 当前处于离线状态：可浏览已缓存工地与最近进度，填报内容将进入本地队列，联网后自动补发
        </div>
      )}
      <div className="topbar row-between">
        <h1>🏗️ 社区改造进度播报</h1>
        <div className="row gap6">
          <span className="badge badge-approved" style={{ background: '#f1f5f9', color: '#475569' }}>
            {ROLE_TEXT[user.role]} · {user.name.split('（')[0]}
          </span>
          <button className="btn-outline" style={{ padding: '6px 10px' }} onClick={logout}>切换</button>
        </div>
      </div>
      {page}
      <nav className="tabbar">
        {tabs.map((t) => {
          const target = t.hash.slice(1);
          const active = target === `/${user.role}`
            ? pathname === target || pathname === `${target}/`
            : pathname.startsWith(target);
          return (
            <button
              key={t.hash}
              className={active ? 'active' : ''}
              onClick={() => navigate(t.hash)}
            >
              <span className="ico">{t.ico}</span>
              {t.label}
            </button>
          );
        })}
      </nav>
    </>
  );
}

import SiteListPage from './pages/SiteListPage.jsx';

export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="empty"><span className="ico">⏳</span>加载中…</div>;
  if (!user) return <LoginPage />;
  return <Shell />;
}
