import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { useAuthStore } from './stores/auth';
import './styles/main.css';

const app = createApp(App);
app.use(createPinia());

// 先恢复会话（含跨页签监听），再装路由，保证首个导航的守卫能读到登录态
useAuthStore().init();

app.use(router);
app.mount('#app');
