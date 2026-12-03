<script setup>
// 接口请求监控抽屉：展示分页/延迟请求与被 AbortController 取消的旧请求
import { useNetLogStore } from '@/stores/netlog'
import Icon from './Icon.vue'

const netlog = useNetLogStore()

function statusText(e) {
  if (e.status === 'pending') return '请求中'
  if (e.aborted) return '已取消'
  if (e.ok) return `${e.status} · ${e.ms}ms`
  return `失败 ${e.status || ''}`
}
function statusCls(e) {
  if (e.status === 'pending') return 'st-pending'
  if (e.aborted) return 'st-abort'
  if (e.ok) return 'st-ok'
  return 'st-err'
}
function methodCls(m) {
  return { GET: 'm-get', POST: 'm-post', PUT: 'm-put', DELETE: 'm-del' }[m] || 'm-get'
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="netlog.drawerOpen" class="drawer-overlay" @click="netlog.toggleDrawer(false)" />
    </Transition>
    <Transition name="slide-right">
      <aside v-if="netlog.drawerOpen" class="req-drawer" aria-label="请求监控">
        <div class="drawer-head">
          <div>
            <h3><Icon name="terminal" :size="17" /> 接口请求监控</h3>
            <p>模拟延迟 + 分页；快速切换路由时旧请求会被取消</p>
          </div>
          <button class="modal-close" @click="netlog.toggleDrawer(false)"><Icon name="close" :size="18" /></button>
        </div>
        <div class="drawer-tools">
          <span class="legend"><i class="lg st-ok" />成功</span>
          <span class="legend"><i class="lg st-pending" />进行中</span>
          <span class="legend"><i class="lg st-abort" />已取消</span>
          <button class="btn btn-xs" @click="netlog.clear()">清空</button>
        </div>
        <div class="drawer-list">
          <div v-for="e in netlog.entries" :key="e.id" class="req-item">
            <div class="req-line1">
              <span class="method" :class="methodCls(e.method)">{{ e.method }}</span>
              <span class="req-url mono ellipsis" :title="e.url">{{ e.url }}</span>
            </div>
            <div class="req-line2">
              <span class="req-time mono">{{ e.at }}</span>
              <span class="req-status" :class="statusCls(e)">{{ statusText(e) }}</span>
            </div>
            <div v-if="e.message" class="req-msg ellipsis">{{ e.message }}</div>
          </div>
          <div v-if="!netlog.entries.length" class="empty-state"><p>暂无请求记录</p></div>
        </div>
        <div class="drawer-foot">
          <Icon name="info" :size="14" />
          切换到交付单详情后再快速切走，可看到对应的 Abort 记录
        </div>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.drawer-overlay { position: fixed; inset: 0; background: rgba(20,28,24,.35); z-index: 120; }
.req-drawer {
  position: fixed; top: 0; right: 0; bottom: 0; width: 440px; max-width: 94vw; z-index: 121;
  background: var(--surface); box-shadow: var(--shadow-l); display: flex; flex-direction: column;
}
.slide-right-enter-active, .slide-right-leave-active { transition: transform .24s cubic-bezier(.2,.8,.2,1); }
.slide-right-enter-from, .slide-right-leave-to { transform: translateX(100%); }
.drawer-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px 20px 14px; border-bottom: 1px solid var(--line); }
.drawer-head h3 { font-size: 16px; display: flex; align-items: center; gap: 8px; }
.drawer-head p { font-size: 12px; color: var(--ink-3); margin-top: 4px; }
.drawer-tools { display: flex; align-items: center; gap: 12px; padding: 10px 20px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.legend { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--ink-2); }
.lg { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.lg.st-ok { background: var(--success); } .lg.st-pending { background: var(--accent); animation: pulse 1s infinite; } .lg.st-abort { background: var(--ink-3); }
@keyframes pulse { 50% { opacity: .35; } }
.drawer-tools .btn { margin-left: auto; }
.drawer-list { flex: 1; overflow-y: auto; padding: 10px 14px; }
.req-item { border: 1px solid var(--line); border-radius: 10px; padding: 9px 12px; margin-bottom: 8px; background: var(--surface-2); }
.req-line1 { display: flex; align-items: center; gap: 8px; }
.method { font-family: var(--mono); font-size: 10.5px; font-weight: 800; padding: 2px 6px; border-radius: 5px; flex: none; }
.m-get { background: var(--primary-soft); color: var(--primary-deep); }
.m-post { background: var(--info-soft); color: var(--info); }
.m-put { background: var(--warn-soft); color: var(--warn); }
.m-del { background: var(--danger-soft); color: var(--danger); }
.req-url { font-size: 12px; color: var(--ink); flex: 1; min-width: 0; }
.req-line2 { display: flex; justify-content: space-between; align-items: center; margin-top: 5px; }
.req-time { font-size: 10.5px; color: var(--ink-3); }
.req-status { font-size: 11.5px; font-weight: 700; font-family: var(--mono); }
.st-ok { color: var(--success); } .st-pending { color: var(--accent); } .st-abort { color: var(--ink-3); } .st-err { color: var(--danger); }
.req-msg { font-size: 11px; color: var(--danger); margin-top: 3px; }
.drawer-foot { padding: 12px 20px; border-top: 1px solid var(--line); font-size: 12px; color: var(--ink-3); display: flex; gap: 8px; align-items: flex-start; background: var(--surface-2); }
.drawer-foot .icon-svg { margin-top: 1px; flex: none; }
</style>
