import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  { path: '/', redirect: '/checklist' },
  {
    path: '/checklist',
    name: 'checklist',
    component: () => import('./views/ChecklistView.vue'),
    meta: { title: '清单核对', icon: 'Grid' },
  },
  {
    path: '/review',
    name: 'review',
    component: () => import('./views/ReviewView.vue'),
    meta: { title: '复核工作台', icon: 'Checked' },
  },
  {
    path: '/overview',
    name: 'overview',
    component: () => import('./views/OverviewView.vue'),
    meta: { title: '概览统计', icon: 'DataAnalysis' },
  },
  {
    path: '/records',
    name: 'records',
    component: () => import('./views/RecordsView.vue'),
    meta: { title: '变更记录', icon: 'Tickets' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/checklist' },
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

router.afterEach((to) => {
  document.title = `${to.meta.title ? to.meta.title + ' · ' : ''}社区微改造项目清单核对平台`
})
