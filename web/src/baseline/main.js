import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from '@/router'
import BaselineHome from './BaselineHome.vue'
import '../styles/main.css'

// 基线构建配置了 inlineDynamicImports：
// 主应用路由中的所有 () => import(...) 懒加载视图会被内联进这一个首屏 chunk，
// 等价于“优化前：所有路由模块同步打包、首屏全量加载”。
createApp(BaselineHome).use(createPinia()).use(router).mount('#baseline-app')
