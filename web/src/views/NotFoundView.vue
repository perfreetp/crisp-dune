<script setup>
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
const router = useRouter()
</script>

<template>
  <div class="page">
    <div class="card card-pad empty-state" style="padding: 80px 20px">
      <div class="nf-code mono">404</div>
      <Icon name="folder" :size="56" class="empty-ico" />
      <h4>页面不存在</h4>
      <p>您访问的路由可能已被移除，或链接有误。</p>
      <button class="btn btn-primary mt-16" @click="router.push('/')"><Icon name="home" :size="16" /> 返回工作台</button>
    </div>
  </div>
</template>

<style scoped>
.nf-code { font-size: 64px; font-weight: 800; color: var(--primary-soft); -webkit-text-stroke: 2px var(--primary); line-height: 1; margin-bottom: 10px; }
</style>
