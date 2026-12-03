<template>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">麻</span>
        <div>
          <div class="brand-name">麻醉协同平台</div>
          <div class="brand-sub">围手术期 · 三方协同</div>
        </div>
      </div>

      <nav class="nav">
        <router-link
          v-for="item in visibleMenus"
          :key="item.path"
          :to="item.path"
          class="nav-item"
        >
          <span class="nav-icon">{{ item.icon }}</span>
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="sidebar-foot">
        <div class="user-box">
          <div class="user-name">{{ auth.user?.displayName }}</div>
          <div class="user-role">
            <span class="tag blue">{{ roleLabel(auth.user?.role) }}</span>
          </div>
        </div>
        <button class="btn danger small" style="width:100%" @click="onLogout">退出登录</button>
      </div>
    </aside>

    <main class="content">
      <router-view />
    </main>

    <RequestPanel />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import RequestPanel from '@/components/RequestPanel.vue';
import type { Role } from '@/types/api-types';

const auth = useAuthStore();
const router = useRouter();

interface MenuItem { path: string; label: string; icon: string; roles?: Role[] }
const MENUS: MenuItem[] = [
  { path: '/preop', label: '术前评估', icon: '📋', roles: ['ANESTHESIOLOGIST'] },
  { path: '/intraop', label: '术中记录', icon: '💉', roles: ['ANESTHESIOLOGIST', 'NURSE_OR'] },
  { path: '/pacu', label: '复苏出室', icon: '🫁', roles: ['NURSE_PACU', 'ANESTHESIOLOGIST', 'NURSE_OR'] },
  { path: '/followup', label: '术后随访', icon: '📞', roles: ['NURSE_PACU'] },
  { path: '/metrics', label: '请求面板', icon: '📊' },
];

const visibleMenus = computed(() =>
  MENUS.filter((m) => !m.roles || (auth.user && m.roles.includes(auth.user.role))),
);

function roleLabel(role?: Role) {
  return { ANESTHESIOLOGIST: '麻醉医生', NURSE_OR: '手术室护士', NURSE_PACU: '复苏随访护士' }[role || 'ANESTHESIOLOGIST'];
}

async function onLogout() {
  await auth.logout();
  router.push('/login');
}
</script>

<style scoped>
.layout { display: flex; min-height: 100vh; }
.sidebar {
  width: 232px; flex-shrink: 0; background: #101a2c; color: #dce4f0;
  display: flex; flex-direction: column; padding: 18px 14px;
  position: sticky; top: 0; height: 100vh;
}
.brand { display: flex; gap: 10px; align-items: center; padding: 6px 8px 18px; border-bottom: 1px solid rgba(255,255,255,.08); }
.brand-mark {
  width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center;
  background: linear-gradient(135deg, #2563eb, #7c3aed); font-weight: 800; font-size: 18px; color: #fff;
}
.brand-name { font-weight: 700; font-size: 15px; }
.brand-sub { font-size: 11px; color: #8494ab; margin-top: 2px; }
.nav { display: flex; flex-direction: column; gap: 4px; margin-top: 16px; flex: 1; }
.nav-item {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 9px;
  color: #b6c3d6; font-size: 13.5px; transition: all .15s;
}
.nav-item:hover { background: rgba(255,255,255,.07); color: #fff; }
.nav-item.router-link-active { background: var(--primary); color: #fff; font-weight: 600; }
.nav-icon { font-size: 16px; }
.sidebar-foot { border-top: 1px solid rgba(255,255,255,.08); padding-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.user-box { padding: 0 6px; }
.user-name { font-weight: 700; font-size: 14px; }
.user-role { margin-top: 6px; }
.content { flex: 1; padding: 26px 30px; min-width: 0; }
</style>
