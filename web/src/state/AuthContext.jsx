import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import { idb, KV_KEYS } from '../lib/idb';
import { subscribeNetwork, isOnline } from '../lib/network';
import { syncOutbox } from '../lib/outbox';
import { drain } from '../lib/uploadManager';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(isOnline());

  useEffect(() => {
    (async () => {
      // 优先恢复 IndexedDB 会话（离线也能进入身份）
      const cached = await idb.get('kv', KV_KEYS.session);
      if (cached) setUser(cached);
      try {
        const me = await api.get('/api/auth/me');
        setUser(me);
        await idb.set('kv', KV_KEYS.session, me);
      } catch {
        // 离线且服务端不可达：保留缓存身份；未登录则留在登录页
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => subscribeNetwork((s) => {
    setOnline(s.online);
    if (s.online) {
      syncOutbox();
      drain();
    }
  }), []);

  const login = useCallback(async (userId) => {
    const me = await api.post('/api/auth/login', { userId });
    setUser(me);
    await idb.set('kv', KV_KEYS.session, me);
    syncOutbox();
    drain();
    return me;
  }, []);

  const logout = useCallback(async () => {
    try { await api.post('/api/auth/logout'); } catch { /* 离线也允许退出 */ }
    setUser(null);
    await idb.del('kv', KV_KEYS.session);
  }, []);

  if (!ready) {
    return <div className="empty"><span className="ico">⏳</span>正在加载…</div>;
  }

  return (
    <AuthCtx.Provider value={{ user, login, logout, online, ready }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
