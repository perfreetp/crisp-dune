import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// 路由按业务模块拆包：每个视图独立 chunk，进入对应路由时才拉取
// 交付单详情 / 配方详情均为独立懒加载 chunk
const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: '工作台 · 首屏性能与产物体积' },
  },
  {
    path: '/formulas',
    name: 'formula-library',
    component: () => import('@/views/FormulaLibraryView.vue'),
    meta: { title: '配方库' },
  },
  {
    path: '/formulas/new',
    name: 'formula-new',
    component: () => import('@/views/FormulaEditorView.vue'),
    meta: { title: '新建配方单', roles: ['rd'] },
  },
  {
    path: '/formulas/:id/edit',
    name: 'formula-edit',
    component: () => import('@/views/FormulaEditorView.vue'),
    meta: { title: '编辑配方单', roles: ['rd'] },
  },
  {
    path: '/formulas/:id',
    name: 'formula-detail',
    component: () => import('@/views/FormulaDetailView.vue'),
    meta: { title: '配方单详情' },
  },
  {
    path: '/qc',
    name: 'qc-review',
    component: () => import('@/views/QcReviewView.vue'),
    meta: { title: '品控审核', roles: ['qc'] },
  },
  {
    path: '/deliveries',
    name: 'delivery-list',
    component: () => import('@/views/DeliveryListView.vue'),
    meta: { title: '交付记录' },
  },
  {
    path: '/deliveries/:id',
    name: 'delivery-detail',
    component: () => import('@/views/DeliveryDetailView.vue'),
    meta: { title: '交付单详情' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · 味研工坊` : '味研工坊 · 配方试制交付系统'
})

// 角色守卫：受限模块仅对应角色可进入；元数据未加载时先加载
router.beforeEach(async (to) => {
  const roles = to.meta?.roles
  if (!roles) return true
  const auth = useAuthStore()
  if (!auth.loaded) {
    try { await auth.loadMeta() } catch { /* 离线/接口未启时放行，由页面报错 */ }
  }
  if (!roles.includes(auth.role)) return { path: '/' }
  return true
})

export default router
