import { defineStore } from 'pinia';
import { authApi } from '@/api';
import { tokenStore, setSessionExpiredHandler } from '@/api/http';
import { broadcast, initSync, type SyncMessage } from '@/lib/sync';
import type { User } from '@/types/api-types';

const SESSION_KEY = 'ap.session';
const ROUTE_BY_ROLE: Record<User['role'], string> = {
  ANESTHESIOLOGIST: '/preop',
  NURSE_OR: '/intraop',
  NURSE_PACU: '/pacu',
};

interface AuthState {
  user: User | null;
  /** 全局唯一的会话失效提示，替代"每个请求各弹一个登录框" */
  expiredMessage: string;
  stopSync: (() => void) | null;
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({ user: null, expiredMessage: '', stopSync: null }),

  getters: {
    isLoggedIn: (s) => !!s.user && !!tokenStore.access,
    homePath(): string {
      return this.user ? ROUTE_BY_ROLE[this.user.role] : '/login';
    },
  },

  actions: {
    /** 应用启动：恢复本页签会话 + 挂跨页签监听（只挂一次） */
    init() {
      if (this.stopSync) return;
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw && tokenStore.access) {
        try { this.user = JSON.parse(raw) as User; } catch { this.user = null; }
      }
      // 请求层刷新彻底失败时的唯一收口：只弹一次、跨页签同步
      setSessionExpiredHandler((message) => {
        this.handleSessionExpired(message, true);
      });
      this.stopSync = initSync((msg) => this.onSyncMessage(msg));
    },

    onSyncMessage(msg: SyncMessage) {
      switch (msg.kind) {
        case 'login':
          this.user = msg.user as User;
          this.expiredMessage = '';
          break;
        case 'logout':
          this.user = null;
          this.expiredMessage = '';
          break;
        case 'session-expired':
          this.user = null;
          this.expiredMessage = msg.message;
          break;
      }
    },

    async login(username: string, password: string) {
      const res = await authApi.login({ username, password });
      tokenStore.save(res.tokens.accessToken, res.tokens.refreshToken);
      localStorage.setItem(SESSION_KEY, JSON.stringify(res.user));
      this.user = res.user;
      this.expiredMessage = '';
      broadcast({ kind: 'login', user: res.user, at: Date.now() });
      return res.user;
    },

    async logout() {
      try { await authApi.logout(); } catch { /* 即使后端调用失败，本地也要退出干净 */ }
      this.clearLocalSession();
      broadcast({ kind: 'logout', at: Date.now() });
    },

    /** 请求层刷新失败的统一入口；broadcast=true 时通知其他页签一起退出 */
    handleSessionExpired(message: string, broadcastIt: boolean) {
      this.clearLocalSession();
      this.expiredMessage = message;
      if (broadcastIt) broadcast({ kind: 'session-expired', message, at: Date.now() });
    },

    clearLocalSession() {
      tokenStore.clear();
      localStorage.removeItem(SESSION_KEY);
      this.user = null;
    },

    dismissExpired() {
      this.expiredMessage = '';
    },
  },
});
