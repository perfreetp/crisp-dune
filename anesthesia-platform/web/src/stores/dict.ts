import { defineStore } from 'pinia';
import { dictApi } from '@/api';
import type { AsaDictItem, AirwayDictItem, DrugCatalogItem } from '@/types/api-types';

/**
 * 评估字典 + 药品目录。
 * 网络层已做版本化缓存（key 带版本号，后端变更 -> cacheVersion 抬升 -> 旧 key 失效），
 * store 这层再做一次进程内复用，避免同生命周期内重复进网络。
 */
export const useDictStore = defineStore('dict', {
  state: () => ({
    asa: [] as AsaDictItem[],
    airway: [] as AirwayDictItem[],
    drugs: [] as DrugCatalogItem[],
    cacheVersion: '',
    loaded: false,
    loading: false,
  }),
  getters: {
    drugById: (s) => (id: number) => s.drugs.find((d) => d.id === id),
    airwayByCode: (s) => (code: string) => s.airway.find((a) => a.code === code),
  },
  actions: {
    async ensure(force = false) {
      if (this.loading) return;
      if (this.loaded && !force) return;
      this.loading = true;
      try {
        const bundle = await dictApi.bundle();
        // 后端版本号变化（或首次加载）时整体替换
        if (force || bundle.cacheVersion !== this.cacheVersion || !this.loaded) {
          this.asa = bundle.asa;
          this.airway = bundle.airway;
          this.drugs = bundle.drugs;
          this.cacheVersion = bundle.cacheVersion;
        }
        this.loaded = true;
      } finally {
        this.loading = false;
      }
    },
    /** 模拟后端字典变更：抬版本 -> 下次 ensure 必然穿透缓存重新拉取 */
    async bumpRemoteVersion() {
      const r = await dictApi.bumpVersion();
      return r.cacheVersion;
    },
  },
});
