import { NavLink, Outlet, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useOperatorId, setOperatorId } from '../lib/identity';
import { useNetworkDown } from '../lib/network';
import { cx, ROLE_LABEL } from '../lib/format';
import type { Operator } from '../lib/types';

const NAV = [
  { to: '/', label: '地块概览', end: true },
  { to: '/plots/plot-001/zones', label: '分区编辑', end: false },
  { to: '/orders', label: '测产单' },
  { to: '/review', label: '复核台' },
];

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="果园测产协作台首页">
      <span className="brand-logo" aria-hidden>
        <svg viewBox="0 0 32 32" width="26" height="26">
          <path d="M16 29c-1-6-1-10 0-15" stroke="#e8f5d8" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M16 14C10 14 6 10 6 5c5 0 10 3 10 9Z" fill="#a3d977" />
          <path d="M16 11c0-5 4-8 10-8 0 6-4 10-10 10Z" fill="#d9f2c7" />
          <circle cx="11" cy="20" r="3.4" fill="#f59e0b" />
          <circle cx="21" cy="22" r="3" fill="#ef4444" />
        </svg>
      </span>
      <span className="brand-text">
        <strong>果园测产协作台</strong>
        <em>Orchard Yield Collab</em>
      </span>
    </Link>
  );
}

export default function Layout() {
  const operatorId = useOperatorId();
  const offline = useNetworkDown();
  const { data: operators } = useQuery({
    queryKey: ['operators'],
    queryFn: () => apiFetch<Operator[]>('/operators'),
    staleTime: 60_000,
  });
  const current = operators?.find((o) => o.id === operatorId);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav className="main-nav" aria-label="主导航">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) => cx('nav-link', isActive && 'nav-link-active')}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="topbar-actions">
            <label className="operator-switch">
              <span className="operator-label">当前身份</span>
              <select
                className="select select-sm"
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
                aria-label="切换演示身份"
              >
                {operators?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} · {ROLE_LABEL[o.role] || o.role}
                  </option>
                ))}
              </select>
              {current && <span className={cx('role-dot', `role-dot-${current.role}`)} title={current.title} />}
            </label>
          </div>
        </div>
        {offline && (
          <div className="offline-bar" role="alert">
            <span className="offline-dot" />
            网络异常：接口请求已自动重试 2 次仍失败，数据可能不是最新。请确认本地后端服务已启动（<code>npm run server</code> 或 <code>npm run dev</code>）。
          </div>
        )}
      </header>

      <main className="main-container">
        <Outlet />
      </main>

      <footer className="app-footer">
        <span>果园地块测产协作台 · React + TanStack Query + Node + SQLite 本地模拟</span>
        <span>状态变更均记录操作人与时间 · 提交幂等防重</span>
      </footer>
    </div>
  );
}
