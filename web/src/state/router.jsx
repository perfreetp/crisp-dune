// 极简 hash 路由（无第三方依赖，离线友好）
import { createContext, useContext, useEffect, useState } from 'react';

const RouterCtx = createContext(null);

export function RouterProvider({ children }) {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const path = hash.replace(/^#/, '') || '/';
  const [pathname, query = ''] = path.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));

  const navigate = (to) => {
    window.location.hash = to.startsWith('#') ? to : `#${to}`;
  };

  return (
    <RouterCtx.Provider value={{ pathname, params, navigate }}>
      {children}
    </RouterCtx.Provider>
  );
}

export function useRouter() {
  return useContext(RouterCtx);
}
