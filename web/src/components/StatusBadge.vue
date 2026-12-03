<script setup>
import { computed } from 'vue'
import { FORMULA_STATUS, DELIVERY_STATUS } from '@/utils/format'

const props = defineProps({
  status: { type: String, required: true },
  kind: { type: String, default: 'formula' }, // formula | delivery
})
const meta = computed(() => (props.kind === 'delivery' ? DELIVERY_STATUS[props.status] : FORMULA_STATUS[props.status]) || { label: props.status, cls: 'badge-neutral' })
</script>

<template>
  <span class="badge" :class="meta.cls"><span class="dot" />{{ meta.label }}</span>
</template>
