<template>
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-brand">
        <div class="logo">麻</div>
        <h1>围手术期麻醉协同平台</h1>
        <p class="muted">麻醉医生 · 手术室护士 · 复苏随访护士 三方协同</p>
      </div>

      <form @submit.prevent="onSubmit">
        <div class="form-row">
          <label>用户名</label>
          <input v-model="form.username" placeholder="请输入用户名" autocomplete="username" />
        </div>
        <div class="form-row">
          <label>密码</label>
          <input v-model="form.password" type="password" placeholder="请输入密码" autocomplete="current-password" />
        </div>
        <p v-if="error" class="error-text">{{ error }}</p>
        <button class="btn primary" style="width:100%;padding:10px" :disabled="loading">
          {{ loading ? '登录中…' : '登 录' }}
        </button>
      </form>

      <div class="demo-accounts">
        <div class="muted" style="font-size:12px;margin-bottom:8px">演示账号（密码统一 123456），点击自动填充：</div>
        <div class="account-grid">
          <button v-for="a in accounts" :key="a.username" class="account-btn" type="button" @click="fill(a)">
            <strong>{{ a.name }}</strong>
            <span class="muted">{{ a.username }} · {{ a.roleLabel }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { ApiError } from '@/api/http';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const form = reactive({ username: '', password: '' });
const loading = ref(false);
const error = ref('');

const accounts = [
  { username: 'chenys', password: '123456', name: '陈医生', roleLabel: '麻醉医生' },
  { username: 'wanghuli', password: '123456', name: '王护士', roleLabel: '手术室护士' },
  { username: 'zhaoosu', password: '123456', name: '赵复苏', roleLabel: '复苏随访护士' },
];

function fill(a: { username: string; password: string }) {
  form.username = a.username;
  form.password = a.password;
  error.value = '';
}

async function onSubmit() {
  if (!form.username || !form.password) {
    error.value = '请输入用户名和密码';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const user = await auth.login(form.username, form.password);
    const redirect = (route.query.redirect as string) || auth.homePath;
    router.push(redirect || '/');
    void user;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '登录失败，请检查服务是否启动';
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-wrap {
  min-height: 100vh; display: grid; place-items: center;
  background: linear-gradient(135deg, #101a2c 0%, #1d3a6e 55%, #2563eb 100%);
  padding: 24px;
}
.login-card {
  width: 440px; background: #fff; border-radius: 18px; padding: 36px 34px;
  box-shadow: 0 24px 70px rgba(0,0,0,.3);
}
.login-brand { text-align: center; margin-bottom: 26px; }
.logo {
  width: 58px; height: 58px; margin: 0 auto 14px; border-radius: 15px;
  display: grid; place-items: center; font-size: 26px; font-weight: 800; color: #fff;
  background: linear-gradient(135deg, #2563eb, #7c3aed);
}
.login-brand h1 { font-size: 20px; margin: 0 0 8px; }
.demo-accounts { margin-top: 22px; border-top: 1px solid var(--line); padding-top: 16px; }
.account-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.account-btn {
  border: 1px solid var(--line); border-radius: 10px; background: #fafbfd;
  padding: 10px 6px; cursor: pointer; display: flex; flex-direction: column; gap: 4px;
  font-size: 12px; font-family: inherit;
}
.account-btn:hover { border-color: var(--primary); background: var(--primary-soft); }
</style>
