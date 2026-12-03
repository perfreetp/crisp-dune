<script setup>
// 身份切换器：演示研发 / 品控 / 客户三种角色（决定菜单、按钮与数据脱敏）
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import Icon from './Icon.vue'

const auth = useAuthStore()
const open = ref(false)
const rootRef = ref(null)

const groups = computed(() => [
  { role: 'rd', label: '研发员', cls: 'role-rd', users: auth.rdUsers },
  { role: 'qc', label: '品控', cls: 'role-qc', users: auth.qcUsers },
  { role: 'customer', label: '客户', cls: 'role-customer', users: auth.customerUsers },
])

function toggle() { open.value = !open.value }
function pick(id) { auth.switchUser(id); open.value = false }
function onDocClick(e) { if (rootRef.value && !rootRef.value.contains(e.target)) open.value = false }
onMounted(() => document.addEventListener('click', onDocClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))
</script>

<template>
  <div ref="rootRef" class="role-switcher">
    <button class="role-current" @click="toggle" :aria-expanded="open">
      <span class="avatar" :style="{ background: auth.user?.color || '#0e7a5f' }">
        {{ auth.user?.name?.slice(0, 1) || '用' }}
      </span>
      <span class="role-meta">
        <span class="role-name">{{ auth.user?.name || '加载中…' }}</span>
        <span class="role-org">{{ auth.user?.title }} · {{ auth.role === 'customer' ? auth.user?.org : '味研工坊' }}</span>
      </span>
      <Icon name="chevronDown" :size="15" class="caret" :class="{ up: open }" />
    </button>

    <Transition name="pop">
      <div v-if="open" class="role-menu card">
        <div class="role-menu-head">切换演示身份（权限与视图随之变化）</div>
        <div v-for="g in groups" :key="g.role" class="role-group">
          <div class="role-group-label">
            <span class="role-tag" :class="g.cls">{{ g.label }}</span>
          </div>
          <button
            v-for="u in g.users" :key="u.id"
            class="role-option" :class="{ active: u.id === auth.userId }"
            @click="pick(u.id)"
          >
            <span class="avatar sm" :style="{ background: u.color }">{{ u.name.slice(0, 1) }}</span>
            <span class="role-opt-text">
              <strong>{{ u.name }}</strong>
              <small>{{ u.org }} · {{ u.title }}</small>
            </span>
            <Icon v-if="u.id === auth.userId" name="check" :size="16" class="check-ico" />
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.role-switcher { position: relative; }
.role-current {
  display: flex; align-items: center; gap: 10px; width: 100%;
  border: 1px solid var(--line); background: var(--surface); border-radius: 12px;
  padding: 7px 10px; cursor: pointer; text-align: left; transition: border-color .15s, box-shadow .15s;
}
.role-current:hover { border-color: var(--primary); box-shadow: var(--shadow-s); }
.avatar {
  width: 34px; height: 34px; border-radius: 50%; color: #fff; display: grid; place-items: center;
  font-weight: 700; font-size: 15px; flex: none; box-shadow: inset 0 -2px 4px rgba(0,0,0,.15);
}
.avatar.sm { width: 30px; height: 30px; font-size: 13px; }
.role-meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.role-name { font-size: 13.5px; font-weight: 700; line-height: 1.25; }
.role-org { font-size: 11px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.caret { color: var(--ink-3); transition: transform .2s; }
.caret.up { transform: rotate(180deg); }
.role-menu {
  position: absolute; right: 0; top: calc(100% + 8px); width: 320px; max-width: 88vw;
  z-index: 90; padding: 8px; box-shadow: var(--shadow-l); max-height: 70vh; overflow-y: auto;
}
.role-menu-head { font-size: 11.5px; color: var(--ink-3); padding: 6px 10px 8px; font-weight: 600; }
.role-group { margin-bottom: 4px; }
.role-group-label { padding: 4px 8px; }
.role-option {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 10px;
  border: none; background: transparent; border-radius: 9px; cursor: pointer; text-align: left;
}
.role-option:hover { background: var(--primary-soft); }
.role-option.active { background: var(--primary-soft); }
.role-opt-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.role-opt-text strong { font-size: 13px; }
.role-opt-text small { font-size: 11px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.check-ico { color: var(--primary); }
</style>
