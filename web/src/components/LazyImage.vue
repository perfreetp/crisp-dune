<script setup>
// 懒加载图片：进入视口（提前 rootMargin）才设置 src 发起请求；
// 加载前显示骨架占位，占位尺寸由 aspect-ratio 固定，加载完成淡入，杜绝布局跳变。
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import Icon from './Icon.vue'

const props = defineProps({
  src: { type: String, required: true },
  alt: { type: String, default: '' },
  ratio: { type: String, default: '4 / 3' },   // 占位宽高比
  radius: { type: String, default: '8px' },
  eager: { type: Boolean, default: false },
})

const rootRef = ref(null)
const inView = ref(props.eager)
const loaded = ref(false)
const failed = ref(false)
let io = null

function observe() {
  if (props.eager || typeof IntersectionObserver === 'undefined') {
    inView.value = true
    return
  }
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        inView.value = true
        io?.disconnect()
        io = null
      }
    }
  }, { rootMargin: '240px 0px', threshold: 0.01 })
  if (rootRef.value) io.observe(rootRef.value)
}

onMounted(observe)
onBeforeUnmount(() => io?.disconnect())

watch(() => props.src, () => { loaded.value = false; failed.value = false; if (!inView.value && !props.eager) observe() })

function onLoad() { loaded.value = true }
function onError() { failed.value = true; loaded.value = true }
</script>

<template>
  <div
    ref="rootRef"
    class="lazy-img"
    :style="{ aspectRatio: ratio, borderRadius: radius }"
  >
    <div v-if="!loaded" class="lazy-skeleton skeleton" :style="{ borderRadius: radius }" />
    <img
      v-if="inView && !failed"
      :src="src"
      :alt="alt"
      loading="lazy"
      decoding="async"
      :class="{ 'is-loaded': loaded }"
      :style="{ borderRadius: radius }"
      @load="onLoad"
      @error="onError"
    />
    <div v-if="failed" class="lazy-fallback" :style="{ borderRadius: radius }">
      <slot name="fallback">
        <Icon name="image" :size="22" />
      </slot>
    </div>
  </div>
</template>

<style scoped>
.lazy-img {
  position: relative;
  width: 100%;
  overflow: hidden;
  background: #e8e5da;
  flex: none;
}
.lazy-skeleton {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.lazy-img img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity .35s ease;
  background: #e8e5da;
}
.lazy-img img.is-loaded { opacity: 1; }
.lazy-fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: var(--bg-soft);
  color: var(--ink-3);
}
</style>
