import { defineStore } from 'pinia';

export interface RequestEventRow {
  id: number;
  time: string;
  type: string;
  detail: string;
}

/**
 * 请求面板指标：实时反映请求层的排队、合并、缓存命中、刷新等行为。
 * 由 api/http.ts 在运行时直接写入。
 */
export const useMetricsStore = defineStore('metrics', {
  state: () => ({
    inFlight: 0,
    queued: 0,
    merged: 0,
    cacheHits: 0,
    refreshed: 0,
    relayed401: 0,
    totalRequests: 0,
    recentEvents: [] as RequestEventRow[],
  }),
  getters: {
    eventCount: (s) => s.recentEvents.length,
  },
  actions: {
    recordEvent(type: string, detail: string) {
      const id = (this.recentEvents[0]?.id ?? 0) + 1;
      this.recentEvents.unshift({
        id,
        time: new Date().toLocaleTimeString('zh-CN', { hour12: false }) +
          '.' + String(new Date().getMilliseconds()).padStart(3, '0'),
        type,
        detail,
      });
      if (this.recentEvents.length > 60) this.recentEvents.length = 60;
    },
    reset() {
      this.$patch({
        inFlight: 0, queued: 0, merged: 0, cacheHits: 0,
        refreshed: 0, relayed401: 0, totalRequests: 0, recentEvents: [],
      });
    },
  },
});
