import { ref, shallowRef, onBeforeUnmount } from 'vue'

/**
 * 分页长列表数据管理：
 * - 服务端分页 + 模拟延迟
 * - 每次刷新（筛选/搜索/换条件）中止上一个未完成请求（AbortController）
 * - 会话序号保护：即便 abort 未及时生效，旧响应也不能覆盖新页面数据
 * - loadMore 追加下一页
 */
export function usePagedList(fetcher, { pageSize = 30, immediate = true } = {}) {
  const items = shallowRef([])
  const total = ref(0)
  const page = ref(0)
  const loading = ref(false)      // 首页/筛选加载（骨架屏）
  const loadingMore = ref(false)
  const error = ref('')
  const hasMore = ref(false)
  const params = ref({})

  let controller = null
  let session = 0

  function abortCurrent() {
    if (controller) {
      try { controller.abort() } catch { /* */ }
      controller = null
    }
  }

  async function loadFirst(nextParams = params.value) {
    params.value = { ...nextParams }
    abortCurrent()
    const my = ++session
    controller = new AbortController()
    loading.value = true
    error.value = ''
    try {
      const res = await fetcher({ ...params.value, page: 1, pageSize }, controller.signal)
      if (my !== session) return // 已有更新的请求
      items.value = res.items
      total.value = res.total
      page.value = 1
      hasMore.value = !!res.hasMore
    } catch (e) {
      if (e.aborted || my !== session) return
      error.value = e.message || '加载失败'
      items.value = []
      total.value = 0
    } finally {
      if (my === session) loading.value = false
    }
  }

  async function loadMore() {
    if (loading.value || loadingMore.value || !hasMore.value) return
    const my = session
    const nextPage = page.value + 1
    loadingMore.value = true
    try {
      const res = await fetcher({ ...params.value, page: nextPage, pageSize }, undefined)
      if (my !== session) return
      const seen = new Set(items.value.map((x) => x.id))
      const appended = res.items.filter((x) => !seen.has(x.id))
      items.value = [...items.value, ...appended]
      total.value = res.total
      page.value = nextPage
      hasMore.value = !!res.hasMore
    } catch (e) {
      if (!e.aborted) error.value = e.message || '加载更多失败'
    } finally {
      loadingMore.value = false
    }
  }

  function reset() {
    abortCurrent()
    session++
    items.value = []
    total.value = 0
    page.value = 0
    hasMore.value = false
    loading.value = false
    error.value = ''
  }

  onBeforeUnmount(abortCurrent)

  if (immediate) loadFirst()

  return {
    items, total, page, loading, loadingMore, error, hasMore, params,
    loadFirst, loadMore, reset, refresh: () => loadFirst(params.value),
  }
}

/**
 * 可取消的异步任务执行器：
 * 每次 run 中止上一个请求；seq 保证旧响应永远不会提交到视图状态。
 * 组件卸载时自动中止。
 */
export function useAbortable() {
  let controller = null
  let seq = 0

  function abort() {
    if (controller) { try { controller.abort() } catch { /* */ } controller = null }
  }

  /**
   * @param {(signal: AbortSignal) => Promise<any>} task
   * @returns {Promise<{data?: any, aborted?: boolean}>}
   */
  async function run(task) {
    abort()
    const my = ++seq
    controller = new AbortController()
    try {
      const data = await task(controller.signal)
      if (my !== seq) return { aborted: true }
      return { data }
    } catch (e) {
      if (e.aborted || e.name === 'AbortError' || my !== seq) return { aborted: true }
      throw e
    }
  }

  onBeforeUnmount(abort)
  return { run, abort }
}

/**
 * 单资源详情加载（便捷封装）：fetcher 接收 signal，load 可重复调用（如路由参数变化）
 */
export function useDetailResource(fetcher) {
  const data = shallowRef(null)
  const loading = ref(true)
  const error = ref('')
  const { run } = useAbortable()

  async function load() {
    loading.value = true
    error.value = ''
    try {
      const { data: res, aborted } = await run((signal) => fetcher(signal))
      if (aborted) return
      data.value = res
    } catch (e) {
      error.value = e.message || '加载失败'
      data.value = null
    } finally {
      loading.value = false
    }
  }

  return { data, loading, error, load }
}
