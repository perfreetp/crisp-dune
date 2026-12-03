<script setup>
// 状态变更轨迹：时间 + 操作人 + 角色 + 原因（退回原因 / 确认备注等）
import Icon from './Icon.vue'
import { ACTION_META, roleLabel, formatDateTime } from '@/utils/format'

defineProps({
  events: { type: Array, default: () => [] },
  // 交付单视角下，formula 事件的 action 已保留；统一用 action 元数据
  compact: { type: Boolean, default: false },
})

function metaOf(e) {
  if (e.entity_type === 'delivery' && e.action === 'create') return ACTION_META.create_delivery
  return ACTION_META[e.action] || { label: e.action, color: '#64748b', icon: 'dot' }
}
</script>

<template>
  <ol class="timeline" :class="{ compact }">
    <li v-for="(e, i) in events" :key="e.id ?? i" class="tl-item">
      <div class="tl-rail">
        <span class="tl-icon" :style="{ background: metaOf(e).color }">
          <Icon :name="metaOf(e).icon" :size="13" :stroke-width="2.2" />
        </span>
        <span v-if="i < events.length - 1" class="tl-line" />
      </div>
      <div class="tl-body">
        <div class="tl-head">
          <span class="tl-action" :style="{ color: metaOf(e).color }">{{ metaOf(e).label }}</span>
          <span class="tl-time mono">{{ formatDateTime(e.created_at) }}</span>
        </div>
        <div class="tl-actor">
          <span class="role-tag" :class="`role-${e.actor_role}`">{{ roleLabel(e.actor_role) }}</span>
          <span class="tl-name">{{ e.actor_name || '系统' }}</span>
          <span v-if="e.from_status && e.to_status" class="tl-flow mono">
            {{ e.from_status || '—' }} → {{ e.to_status }}
          </span>
        </div>
        <div v-if="e.reason" class="tl-reason" :class="{ reject: e.action === 'reject' }">
          <Icon :name="e.action === 'reject' ? 'alert' : 'info'" :size="14" />
          <span>{{ e.reason }}</span>
        </div>
      </div>
    </li>
    <li v-if="!events.length" class="empty-state" style="padding: 28px 0">
      <p>暂无状态记录</p>
    </li>
  </ol>
</template>

<style scoped>
.timeline { list-style: none; margin: 0; padding: 4px 0; }
.tl-item { display: flex; gap: 14px; }
.tl-rail { display: flex; flex-direction: column; align-items: center; width: 26px; flex: none; }
.tl-icon {
  width: 26px; height: 26px; border-radius: 50%; color: #fff; display: grid; place-items: center;
  box-shadow: 0 0 0 4px var(--surface); flex: none; z-index: 1;
}
.tl-line { flex: 1; width: 2px; background: var(--line); margin: 4px 0; min-height: 22px; }
.tl-body { flex: 1; min-width: 0; padding: 2px 0 22px; }
.compact .tl-body { padding-bottom: 14px; }
.tl-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.tl-action { font-weight: 700; font-size: 13.5px; }
.tl-time { font-size: 11.5px; color: var(--ink-3); }
.tl-actor { display: flex; align-items: center; gap: 8px; margin-top: 5px; flex-wrap: wrap; }
.tl-name { font-size: 12.5px; font-weight: 600; color: var(--ink-2); }
.tl-flow { font-size: 11px; color: var(--ink-3); background: var(--bg-soft); padding: 1px 7px; border-radius: 5px; }
.tl-reason {
  margin-top: 8px; display: flex; gap: 8px; align-items: flex-start;
  background: var(--surface-2); border: 1px solid var(--line); border-radius: 8px;
  padding: 9px 12px; font-size: 12.5px; color: var(--ink-2); line-height: 1.65;
}
.tl-reason .icon-svg { margin-top: 2px; color: var(--info); flex: none; }
.tl-reason.reject { background: var(--danger-soft); border-color: #f3c6d1; color: #8f1030; }
.tl-reason.reject .icon-svg { color: var(--danger); }
</style>
