import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { initPerfObserver } from './utils/perf'
import './styles/main.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// 便于自动化验证 / 调试：可在控制台用 __router.push('/deliveries/d-0001') 快速切换路由
if (typeof window !== 'undefined') window.__router = router

// 首屏性能采集：FCP / LCP（在挂载后立即注册，buffered 回放已发生条目）
initPerfObserver()
