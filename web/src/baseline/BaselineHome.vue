<script setup>
// 优化前基线页面（仅用于 Headless Chrome 实测对比，不参与主应用路由）：
// 1) 所有路由视图被静态引入并打进同一个首屏 chunk（见 baseline/main.js）
// 2) 240 条配方全部渲染为真实 DOM（无虚拟滚动）
// 3) 所有缩略图立即发起加载（无 IntersectionObserver 懒加载、无骨架占位）
import { ref, onMounted } from 'vue'

const rows = ref([])
const loading = ref(true)
const stats = ref(null)

onMounted(async () => {
  try {
    const [s, ...pages] = await Promise.all([
      fetch('/api/stats/overview').then((r) => r.json()),
      ...[1, 2, 3].map((p) => fetch(`/api/formulas?page=${p}&pageSize=100`).then((r) => r.json())),
    ])
    stats.value = s
    rows.value = pages.flatMap((p) => p.items)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="bl-page">
    <header class="bl-top">
      <div class="bl-brand">🌿 味研工坊 <span>优化前基线构建（全量同步包 · 全量 DOM · 图片即时加载）</span></div>
      <div class="bl-top-meta">基线测量专用页面 / baseline</div>
    </header>

    <section class="bl-hero">
      <h1>食品配方研发试制交付系统</h1>
      <p>旧版实现：全部模块随首屏加载，配方库 240 条记录一次性渲染，缩略图全部立即请求。</p>
      <div class="bl-kpis" v-if="stats">
        <div><strong>{{ stats.formulaTotal }}</strong><small>配方单</small></div>
        <div><strong>{{ stats.pendingQcCount }}</strong><small>待审核</small></div>
        <div><strong>{{ stats.deliveryTotal }}</strong><small>交付单</small></div>
        <div><strong>{{ rows.length }}</strong><small>本页全量渲染行</small></div>
      </div>
      <div v-else class="bl-loading">数据加载中…</div>
    </section>

    <section class="bl-table-wrap">
      <table class="bl-table">
        <thead>
          <tr><th>缩略图</th><th>编号</th><th>配方名称</th><th>品类</th><th>状态</th><th>原料数</th><th>研发</th><th>更新时间</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td><img class="bl-thumb" :src="`/api/assets/thumb/formula/${r.id}.svg`" :alt="r.name" /></td>
            <td class="mono">{{ r.code }}</td>
            <td class="bl-name">{{ r.name }}</td>
            <td>{{ r.category }}</td>
            <td>{{ r.status }}</td>
            <td class="mono">{{ r.ingredient_count }}</td>
            <td>{{ r.creator_name }}</td>
            <td class="mono">{{ r.updated_at }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="loading" class="bl-loading">正在全量渲染 {{ 240 }} 行…</div>
    </section>
  </div>
</template>

<style>
/* 基线页使用独立的全局样式（不依赖设计令牌变量也可，但复用 main.css 变量） */
body { background: #f4f2ec; margin: 0; font-family: "PingFang SC", "Microsoft YaHei", sans-serif; }
.bl-page { max-width: 1280px; margin: 0 auto; padding: 0 20px 60px; }
.bl-top { display: flex; justify-content: space-between; align-items: center; padding: 16px 0; border-bottom: 1px solid #e3e0d5; }
.bl-brand { font-size: 18px; font-weight: 800; color: #0a5c48; }
.bl-brand span { font-size: 12px; font-weight: 600; color: #b45309; margin-left: 10px; }
.bl-top-meta { font-size: 12px; color: #8a9388; font-family: monospace; }
.bl-hero { padding: 34px 0 22px; }
.bl-hero h1 { font-size: 30px; margin: 0 0 10px; color: #20291f; }
.bl-hero p { color: #4d574b; margin: 0 0 20px; }
.bl-kpis { display: flex; gap: 14px; }
.bl-kpis div { background: #fff; border: 1px solid #e3e0d5; border-radius: 12px; padding: 14px 22px; display: flex; flex-direction: column; }
.bl-kpis strong { font-size: 26px; font-family: monospace; color: #0e7a5f; }
.bl-kpis small { color: #8a9388; font-size: 12px; }
.bl-table-wrap { background: #fff; border: 1px solid #e3e0d5; border-radius: 14px; overflow: hidden; }
.bl-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.bl-table th { background: #faf9f5; text-align: left; padding: 10px 12px; color: #8a9388; font-size: 12px; }
.bl-table td { padding: 8px 12px; border-bottom: 1px solid #eeebe0; vertical-align: middle; }
.bl-thumb { width: 56px; height: 56px; border-radius: 10px; object-fit: cover; background: #e8e5da; }
.bl-name { font-weight: 700; }
.mono { font-family: Consolas, monospace; font-size: 12px; }
.bl-loading { padding: 30px; text-align: center; color: #8a9388; }
</style>
