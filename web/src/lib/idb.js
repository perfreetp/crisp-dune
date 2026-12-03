// 轻量 IndexedDB 封装（无第三方依赖）
const DB_NAME = 'community-renovation';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv'); // 接口响应缓存、会话等
      }
      if (!db.objectStoreNames.contains('outbox')) {
        const s = db.createObjectStore('outbox', { keyPath: 'clientId', autoIncrement: false });
        s.createIndex('type', 'type', { unique: false });
        s.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains('uploads')) {
        db.createObjectStore('uploads', { keyPath: 'clientFileKey' });
      }
      if (!db.objectStoreNames.contains('chunks')) {
        const s = db.createObjectStore('chunks', { keyPath: 'key' });
        s.createIndex('uploadKey', 'uploadKey', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode = 'readonly') {
  return openDB().then((db) => db.transaction(store, mode).objectStore(store));
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const idb = {
  async get(store, key) {
    return wrap((await tx(store)).get(key));
  },
  async set(store, key, value) {
    const s = await tx(store, 'readwrite');
    await wrap(s.put(value, key));
  },
  async put(store, value, key) {
    const s = await tx(store, 'readwrite');
    await wrap(s.put(value, key));
  },
  async del(store, key) {
    const s = await tx(store, 'readwrite');
    await wrap(s.delete(key));
  },
  async all(store) {
    return wrap((await tx(store)).getAll());
  },
  async keys(store) {
    return wrap((await tx(store)).getAllKeys());
  },
  async clear(store) {
    const s = await tx(store, 'readwrite');
    await wrap(s.clear());
  },
  async byIndex(store, indexName, value) {
    const s = await tx(store);
    return wrap(s.index(indexName).getAll(value));
  },
};

// ---- 业务语义封装 ----
export const KV_KEYS = {
  sites: 'cache:sites',
  timeline: (siteId) => `cache:timeline:${siteId}`,
  progress: (id) => `cache:progress:${id}`,
  notifications: 'cache:notifications',
  session: 'session:user',
  queueMeta: 'queue:meta',
};
