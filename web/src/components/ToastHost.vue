<script setup>
import { useToastStore } from '@/stores/toast'
import Icon from './Icon.vue'
const toast = useToastStore()
const iconOf = (t) => (t === 'success' ? 'check' : t === 'error' ? 'alert' : 'info')
</script>

<template>
  <div class="toast-host">
    <TransitionGroup name="fade">
      <div v-for="t in toast.items" :key="t.id" class="toast" :class="t.type">
        <Icon :name="iconOf(t.type)" :size="17" />
        <span>{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>
