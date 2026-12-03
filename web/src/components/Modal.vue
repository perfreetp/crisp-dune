<script setup>
// 通用模态框：teleport 到 body，ESC / 遮罩关闭，打开时锁定滚动
import { watch, onBeforeUnmount } from 'vue'
import Icon from './Icon.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  size: { type: String, default: '' }, // 'lg'
  closeOnOverlay: { type: Boolean, default: true },
})
const emit = defineEmits(['close'])

function close() { emit('close') }
function onKey(e) { if (e.key === 'Escape' && props.open) close() }

watch(() => props.open, (v) => {
  if (v) {
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
  } else {
    document.removeEventListener('keydown', onKey)
    document.body.style.overflow = ''
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="open" class="modal-overlay" @click.self="closeOnOverlay && close()">
        <Transition name="pop" appear>
          <div class="modal" :class="{ 'modal-lg': size === 'lg' }" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h3>{{ title }}</h3>
              <button class="modal-close" aria-label="关闭" @click="close"><Icon name="close" :size="18" /></button>
            </div>
            <div class="modal-body">
              <slot />
            </div>
            <div v-if="$slots.footer" class="modal-foot">
              <slot name="footer" />
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>
