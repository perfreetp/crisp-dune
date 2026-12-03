<script setup>
// 定高虚拟滚动列表：只渲染可视区 + overscan 的行，长列表（数百条）保持流畅。
// 外层容器高度由父级通过 height/style 控制；滚动到底部附近触发 reach-end 加载下一页。
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'

const props = defineProps({
  items: { type: Array, required: true },
  itemHeight: { type: Number, default: 96 },
  overscan: { type: Number, default: 6 },
  loadingMore: { type: Boolean, default: false },
  hasMore: { type: Boolean, default: false },
  // 初始骨架行数（items 为空且 loading 时）
  skeletonCount: { type: Number, default: 6 },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['reach-end', 'scroll'])

const viewport = ref(null)
const scrollTop = ref(0)
const viewH = ref(600)
let ro = null
let raf = 0

const totalHeight = computed(() => props.items.length * props.itemHeight)

const visibleRange = computed(() => {
  const start = Math.max(0, Math.floor(scrollTop.value / props.itemHeight) - props.overscan)
  const visibleCount = Math.ceil(viewH.value / props.itemHeight) + props.overscan * 2
  const end = Math.min(props.items.length, start + visibleCount)
  return { start, end }
})

const visibleItems = computed(() => {
  const { start, end } = visibleRange.value
  const slice = props.items.slice(start, end)
  return slice.map((item, i) => ({ item, index: start + i }))
})

const offsetY = computed(() => visibleRange.value.start * props.itemHeight)

function onScroll() {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(() => {
    const el = viewport.value
    if (!el) return
    scrollTop.value = el.scrollTop
    emit('scroll', { top: el.scrollTop, height: el.clientHeight })
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - props.itemHeight * 4) {
      emit('reach-end')
    }
  })
}

function measure() {
  if (viewport.value) viewH.value = viewport.value.clientHeight || 600
}

onMounted(() => {
  measure()
  ro = new ResizeObserver(measure)
  if (viewport.value) ro.observe(viewport.value)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  cancelAnimationFrame(raf)
})

// 筛选后回到顶部
watch(() => props.items, async (n, o) => {
  if (n.length < (o?.length || 0)) {
    await nextTick()
    if (viewport.value) viewport.value.scrollTop = 0
    scrollTop.value = 0
  }
})

defineExpose({ scrollToTop: () => { if (viewport.value) viewport.value.scrollTop = 0 } })
</script>

<template>
  <div ref="viewport" class="virtual-viewport" @scroll.passive="onScroll">
    <!-- 初始加载骨架：固定行高占位 -->
    <div v-if="loading && items.length === 0" class="virtual-phantom" :style="{ height: skeletonCount * itemHeight + 'px' }">
      <div v-for="n in skeletonCount" :key="'sk' + n" class="virtual-row" :style="{ height: itemHeight + 'px' }">
        <slot name="skeleton" :n="n">
          <div class="sk-row">
            <div class="skeleton" :style="{ width: itemHeight * 0.62 + 'px', height: itemHeight * 0.62 + 'px', borderRadius: '10px' }" />
            <div style="flex:1; display:flex; flex-direction:column; gap:10px; justify-content:center; min-width:0">
              <div class="skeleton skeleton-line" style="width: 42%; height: 16px" />
              <div class="skeleton skeleton-line" style="width: 72%; height: 12px" />
            </div>
          </div>
        </slot>
      </div>
    </div>

    <div v-else class="virtual-phantom" :style="{ height: totalHeight + 'px' }">
      <div
        class="virtual-window"
        :style="{ transform: `translateY(${offsetY}px)` }"
      >
        <div
          v-for="{ item, index } in visibleItems"
          :key="item.id ?? index"
          class="virtual-row"
          :style="{ height: itemHeight + 'px' }"
        >
          <slot :item="item" :index="index" />
        </div>
      </div>

      <!-- 底部加载更多 / 结束提示（占据文档流末尾，随滚动自然出现） -->
      <div v-if="items.length > 0" class="virtual-footer">
        <div v-if="loadingMore" class="flex gap-8 muted text-sm" style="justify-content:center; padding: 14px 0">
          <span class="spinner dark" /> 正在加载更多…
        </div>
        <div v-else-if="!hasMore" class="muted text-xs" style="text-align:center; padding: 16px 0 8px">
          — 已加载全部 {{ items.length }} 条 —
        </div>
      </div>
    </div>

    <div v-if="!loading && items.length === 0" class="empty-slot">
      <slot name="empty" />
    </div>
  </div>
</template>

<style scoped>
.virtual-viewport {
  position: relative;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
}
.virtual-phantom { position: relative; width: 100%; }
.virtual-window {
  position: absolute;
  top: 0; left: 0; right: 0;
  will-change: transform;
}
.virtual-row { width: 100%; padding: 0; }
.sk-row { display: flex; align-items: center; gap: 14px; height: 100%; padding: 10px 16px; }
.virtual-footer { position: relative; }
.empty-slot { padding: 8px 0; }
</style>
