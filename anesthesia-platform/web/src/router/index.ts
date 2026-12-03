import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import type { Role } from '@/types/api-types';

declare module 'vue-router' {
  interface RouteMeta {
    roles?: Role[];
    public?: boolean;
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      { path: '', redirect: () => useAuthStore().homePath },
      {
        path: 'preop',
        name: 'preop',
        component: () => import('@/views/PreopView.vue'),
        meta: { roles: ['ANESTHESIOLOGIST'] },
      },
      {
        path: 'intraop',
        name: 'intraop',
        component: () => import('@/views/IntraopView.vue'),
        meta: { roles: ['ANESTHESIOLOGIST', 'NURSE_OR'] },
      },
      {
        path: 'pacu',
        name: 'pacu',
        component: () => import('@/views/PacuView.vue'),
        meta: { roles: ['NURSE_PACU', 'ANESTHESIOLOGIST', 'NURSE_OR'] },
      },
      {
        path: 'followup',
        name: 'followup',
        component: () => import('@/views/FollowUpView.vue'),
        meta: { roles: ['NURSE_PACU'] },
      },
      {
        path: 'metrics',
        name: 'metrics',
        component: () => import('@/views/MetricsView.vue'),
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  if (to.meta.public) {
    if (auth.isLoggedIn && to.name === 'login') return auth.homePath;
    return true;
  }
  if (!auth.isLoggedIn) return { name: 'login', query: { redirect: to.fullPath } };
  if (to.meta.roles && auth.user && !to.meta.roles.includes(auth.user.role)) {
    return auth.homePath;
  }
  return true;
});
