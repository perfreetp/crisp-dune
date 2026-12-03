<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useNetLogStore } from '@/stores/netlog'
import Icon from '@/components/Icon.vue'
import RoleSwitcher from '@/components/RoleSwitcher.vue'
import RequestDrawer from '@/components/RequestDrawer.vue'
import ToastHost from '@/components/ToastHost.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const netlog = useNetLogStore()
const navOpen = ref(false)

const NAV = [
  { to: '/', label: '工作台', icon: 'home', roles: ['rd', 'qc', 'customer'] },
  { to: '/formulas', label: '配方库', icon: 'flask', roles: ['rd', 'qc'] },
  { to: '/qc', label: '品控审核', icon: 'clipboard', roles: ['qc'] },
  { to: '/deliveries', label: '交付记录', icon: 'truck', roles: ['rd', 'qc', 'customer'] },
]

const visibleNav = computed(() => NAV.filter((n) => n.roles.includes(auth.role)))
const currentTitle = computed(() => route.meta.title || '味研工坊')
const pendingReqCount = computed(() => netlog.entries.filter((e) => e.status === 'pending').length)

onMounted(async () => {
  try { await auth.loadMeta() } catch { /* 接口未启动时仍可显示外壳 */ }
})

// 角色路由守卫：无权限的模块回到工作台
router.beforeEach((to) => {
  const roles = to.meta?.roles
  if (roles && auth.loaded && !roles.includes(auth.role)) {
    return { path: '/' }
  }
  return true
})

watch(() => route.path, () => { navOpen.value = false })

function isActive(to) {
  if (to === '/') return route.path === '/'
  return route.path.startsWith(to)
}
</script>

<template>
  <div class="app-shell">
    <!-- 移动端遮罩 -->
    <Transition name="fade">
      <div v-if="navOpen" class="sidebar-mask" @click="navOpen = false" />
    </Transition>

    <!-- 侧边导航 -->
    <aside class="app-sidebar" :class="{ open: navOpen }">
      <div class="brand">
        <span class="brand-mark"><Icon name="leaf" :size="22" :stroke-width="2" /></span>
        <span class="brand-text">
          <strong>味研工坊</strong>
          <small>配方试制交付系统</small>
        </span>
      </div>

      <nav class="side-nav">
        <RouterLink
          v-for=" item in visibleNav"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: isActive(item.to) }"
        >
          <Icon :name="item.icon" :size="19" />
          <span>{{ item.label }}</span>
          <span v-if="item.to === '/qc' && auth.isQc" class="nav-badge">审核</span>
        </RouterLink>
      </nav>

      <div class="side-foot">
        <div class="api-status">
          <span class="status-led" />
          <span>本地模拟 API · :3001</span>
        </div>
        <p class="side-note">Vue3 · Pinia · Router 懒加载<br />Express · SQLite · 虚拟滚动</p>
      </div>
    </aside>

    <!-- 主区域 -->
    <div class="app-main">
      <header class="app-topbar">
        <button class="icon-btn mobile-menu" aria-label="打开菜单" @click="navOpen = true">
          <Icon name="menu" :size="21" />
        </button>
        <div class="topbar-title">
          <h1>{{ currentTitle }}</h1>
        </div>
        <div class="topbar-right">
          <button class="btn btn-sm btn-ghost req-btn" @click="netlog.toggleDrawer(true)">
            <Icon name="terminal" :size="16" />
            <span class="req-label">请求监控</span>
            <span v-if="pendingReqCount" class="req-pulse">{{ pendingReqCount }}</span>
          </button>
          <div class="topbar-role">
            <RoleSwitcher />
          </div>
        </div>
      </header>

      <main class="app-content">
        <RouterView v-slot="{ Component }">
          <Transition name="fade" mode="out-in">
            <component :is="Component" :key="route.fullPath" />
          </Transition>
        </RouterView>
      </main>
    </div>

    <RequestDrawer />
    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell { min-height: 100vh; }

.app-sidebar {
  position: fixed; top: 0; left: 0; bottom: 0; width: var(--sidebar-w);
  background: linear-gradient(180deg, #12352b 0%, #0d2a22 100%);
  color: #dfe9e2; display: flex; flex-direction: column; z-index: 80;
  transition: transform .25s cubic-bezier(.2,.8,.2,1);
}
.brand { display: flex; align-items: center; gap: 11px; padding: 20px 18px 18px; border-bottom: 1px solid rgba(255,255,255,.08); }
.brand-mark {
  width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;
  background: linear-gradient(135deg, #17a37f, #0e7a5f); color: #fff; box-shadow: 0 6px 16px -4px rgba(14,122,95,.7);
}
.brand-text { display: flex; flex-direction: column; }
.brand-text strong { color: #fff; font-size: 17px; letter-spacing: 1px; }
.brand-text small { color: rgba(223,233,226,.55); font-size: 11px; margin-top: 2px; letter-spacing: .5px; }

.side-nav { flex: 1; padding: 14px 12px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; }
.nav-item {
  display: flex; align-items: center; gap: 11px; padding: 11px 13px; border-radius: 11px;
  color: rgba(223,233,226,.78); font-size: 14px; font-weight: 600; position: relative;
  transition: background .15s, color .15s;
}
.nav-item:hover { background: rgba(255,255,255,.07); color: #fff; }
.nav-item.active { background: rgba(23,163,127,.22); color: #fff; }
.nav-item.active::before {
  content: ""; position: absolute; left: -12px; top: 50%; transform: translateY(-50%);
  width: 4px; height: 22px; border-radius: 0 4px 4px 0; background: #34d399;
}
.nav-badge { margin-left: auto; font-size: 10.5px; background: var(--accent); color: #fff; padding: 1px 7px; border-radius: 999px; font-weight: 700; }

.side-foot { padding: 14px 18px 18px; border-top: 1px solid rgba(255,255,255,.08); }
.api-status { display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgba(223,233,226,.8); font-weight: 600; }
.status-led { width: 8px; height: 8px; border-radius: 50%; background: #34d399; box-shadow: 0 0 0 3px rgba(52,211,153,.18); animation: led 2s infinite; }
@keyframes led { 50% { box-shadow: 0 0 0 5px rgba(52,211,153,.08); } }
.side-note { margin-top: 8px; font-size: 10.5px; line-height: 1.7; color: rgba(223,233,226,.4); }

.sidebar-mask { position: fixed; inset: 0; background: rgba(15,25,21,.5); z-index: 79; }

.app-main { margin-left: var(--sidebar-w); min-height: 100vh; display: flex; flex-direction: column; min-width: 0; }
.app-topbar {
  height: var(--topbar-h); position: sticky; top: 0; z-index: 60;
  display: flex; align-items: center; gap: 14px; padding: 0 24px;
  background: rgba(244,242,236,.86); backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.topbar-title { min-width: 0; }
.topbar-title h1 { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar-right { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.topbar-role { width: 248px; }
.icon-btn { width: 38px; height: 38px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; display: none; place-items: center; color: var(--ink-2); }
.req-btn { position: relative; }
.req-pulse {
  position: absolute; top: -5px; right: -5px; min-width: 17px; height: 17px; padding: 0 4px;
  background: var(--danger); color: #fff; border-radius: 999px; font-size: 10.5px; font-weight: 800;
  display: grid; place-items: center; font-family: var(--mono); border: 2px solid var(--bg);
}
.app-content { flex: 1; min-width: 0; }

@media (max-width: 1080px) {
  .topbar-role { width: 210px; }
  .req-label { display: none; }
}
@media (max-width: 860px) {
  .app-sidebar { transform: translateX(-100%); width: 260px; }
  .app-sidebar.open { transform: translateX(0); box-shadow: var(--shadow-l); }
  .app-main { margin-left: 0; }
  .icon-btn.mobile-menu { display: grid; }
  .app-topbar { padding: 0 14px; gap: 10px; }
  .topbar-role { width: auto; flex: 1; max-width: 220px; }
  .role-org { display: none; }
}
@media (max-width: 560px) {
  .topbar-title h1 { font-size: 14.5px; }
  .topbar-right { gap: 8px; }
  .req-btn { padding: 0 9px; }
  .role-current { padding: 5px 8px; }
  .role-meta .role-name { font-size: 12.5px; }
}
</style>
