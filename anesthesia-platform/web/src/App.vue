<template>
  <router-view />

  <!-- 全局唯一的会话失效弹窗：请求层排队刷新彻底失败时只出现这一个，绝不是每请求各弹 -->
  <div v-if="auth.expiredMessage" class="modal-mask">
    <div class="modal-card">
      <h3>会话已失效</h3>
      <p>{{ auth.expiredMessage }}</p>
      <p class="modal-hint">该状态已同步到全部已打开的页签，请重新登录。</p>
      <button class="btn primary" @click="goLogin">重新登录</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const router = useRouter();

function goLogin() {
  auth.dismissExpired();
  router.push('/login');
}
</script>
