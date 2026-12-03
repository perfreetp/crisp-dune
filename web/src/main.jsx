import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './state/AuthContext.jsx';
import { ToastProvider } from './state/ToastContext.jsx';
import { RouterProvider } from './state/router.jsx';
import { startNetworkWatchdog } from './lib/network';
import './styles.css';

startNetworkWatchdog();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  </React.StrictMode>
);

// 注册 Service Worker（离线壳）
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('SW 注册失败（不影响在线使用）:', err);
    });
  });
}
