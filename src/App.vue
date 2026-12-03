<template>
  <div class="app-shell">
    <header class="app-header">
      <div class="brand">
        <div class="brand-logo">
          <el-icon :size="22"><OfficeBuilding /></el-icon>
        </div>
        <div class="brand-text">
          <h1>社区微改造项目清单核对平台</h1>
          <span>街道项目办 · 设计复核团队 协同核对</span>
        </div>
      </div>

      <nav class="main-nav">
        <router-link
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          active-class="active"
        >
          <el-icon :size="17"><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
          <em v-if="item.badge === 'draft' && checkStore.stagingCount > 0" class="nav-badge">
            {{ checkStore.stagingCount > 99 ? '99+' : checkStore.stagingCount }}
          </em>
        </router-link>
      </nav>

      <div class="header-right">
        <el-dropdown trigger="click" @command="onIdentity">
          <div class="identity-chip">
            <div class="avatar">{{ session.current.name.slice(0, 1) }}</div>
            <div class="identity-text">
              <span class="identity-name">{{ session.current.name }}</span>
              <span class="identity-role" :class="{ reviewer: session.isReviewer }">{{ session.current.roleLabel }}</span>
            </div>
            <el-icon class="caret"><ArrowDown /></el-icon>
          </div>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item disabled class="id-group-title">切换模拟登录身份（操作将记录到人）</el-dropdown-item>
              <el-dropdown-item v-for="id in session.identities" :key="id.id" :command="id.id" :icon="id.role === 'reviewer' ? UserFilled : User">
                <span :class="{ 'id-current': id.id === session.current.id }">{{ id.operator }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <main class="app-main">
      <router-view v-slot="{ Component }">
        <component :is="Component" />
      </router-view>
    </main>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  OfficeBuilding, Grid, Checked, DataAnalysis, Tickets, ArrowDown, User, UserFilled,
} from '@element-plus/icons-vue'
import { useSessionStore } from './store/session.js'
import { useCheckStore } from './store/check.js'

const session = useSessionStore()
const checkStore = useCheckStore()

const navItems = computed(() => [
  { to: '/checklist', label: '清单核对', icon: Grid, badge: 'draft' },
  { to: '/review', label: '复核工作台', icon: Checked },
  { to: '/overview', label: '概览统计', icon: DataAnalysis },
  { to: '/records', label: '变更记录', icon: Tickets },
])

function onIdentity(id) {
  session.switchTo(id)
}
</script>

<style scoped>
.app-shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #e9eef6;
}
.app-header {
  height: 62px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 18px;
  background: linear-gradient(90deg, #0b2a6b 0%, #1448b8 55%, #1d6fe0 100%);
  color: #fff;
  box-shadow: 0 2px 12px rgba(11, 42, 107, 0.28);
  z-index: 100;
  position: relative;
}
.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  flex-shrink: 0;
}
.brand-logo {
  width: 40px;
  height: 40px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}
.brand-text h1 {
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 1px;
  white-space: nowrap;
}
.brand-text span {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.72);
  letter-spacing: 0.5px;
}
.main-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  justify-content: center;
}
.nav-item {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 16px;
  border-radius: 9px;
  color: rgba(255, 255, 255, 0.78);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}
.nav-item:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.nav-item.active {
  background: rgba(255, 255, 255, 0.2);
  color: #fff;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25);
}
.nav-badge {
  position: absolute;
  top: 1px;
  right: 2px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
  background: #ff4d4f;
  color: #fff;
  font-size: 10.5px;
  font-style: normal;
  font-weight: 700;
  line-height: 17px;
  text-align: center;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}
.header-right {
  flex-shrink: 0;
}
.identity-chip {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 5px 10px 5px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.22);
  cursor: pointer;
  transition: background 0.15s;
}
.identity-chip:hover {
  background: rgba(255, 255, 255, 0.2);
}
.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: linear-gradient(135deg, #ffd666, #fa8c16);
  color: #5c2d00;
  font-weight: 800;
  font-size: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.identity-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.identity-name {
  font-size: 13.5px;
  font-weight: 700;
}
.identity-role {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.7);
}
.identity-role.reviewer {
  color: #b7eb8f;
}
.caret {
  color: rgba(255, 255, 255, 0.75);
  font-size: 12px;
}
.id-group-title {
  font-size: 12px;
  color: #94a3b8;
  cursor: default;
}
.id-current {
  font-weight: 700;
  color: #1d4ed8;
}
.app-main {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
}
@media (max-width: 1100px) {
  .brand-text span { display: none; }
  .nav-item { padding: 9px 10px; }
  .identity-text { display: none; }
}
@media (max-width: 760px) {
  .brand-text h1 { font-size: 14px; letter-spacing: 0; }
  .nav-item span { display: none; }
  .nav-item { padding: 9px 12px; }
  .app-header { gap: 8px; padding: 0 10px; }
}
</style>
