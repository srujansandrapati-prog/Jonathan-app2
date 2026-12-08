const DB_NAME = 'JonathanOfflineDB';
const DB_VERSION = 1;

export const STORES = {
  SLOTS: 'slots',
  TASKS: 'tasks',
  ALARMS: 'alarms',
  FOCUS_SESSIONS: 'focusSessions',
  CHECKINS: 'checkins',
  DIARY: 'diary',
  PRAYERS: 'prayers',
  WORD: 'word',
  MEDIA: 'media',
  GOALS: 'goals',
  MEMORIES: 'memories',
  VAULT: 'vault',
  EMBEDDINGS: 'embeddings',
  SETTINGS: 'settings'
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      const create = (name, keyPath = 'id', indexes = []) => {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath });
          indexes.forEach(([idxName, path, options]) => {
            store.createIndex(idxName, path, options || { unique: false });
          });
        }
      };

      create(STORES.SLOTS, 'id', [['startTime', 'startTime']]);
      create(STORES.TASKS, 'id', [['date', 'date'], ['completed', 'completed']]);
      create(STORES.ALARMS, 'id', [['time', 'time']]);
      create(STORES.FOCUS_SESSIONS, 'id', [['date', 'date'], ['slotId', 'slotId']]);
      create(STORES.CHECKINS, 'id', [['date', 'date']]);
      create(STORES.DIARY, 'id', [['date', 'date']]);
      create(STORES.PRAYERS, 'id', [['status', 'status']]);
      create(STORES.WORD, 'id', [['type', 'type'], ['mood', 'mood']]);
      create(STORES.MEDIA, 'id', [['type', 'type']]);
      create(STORES.GOALS, 'id', [['status', 'status']]);
      create(STORES.MEMORIES, 'id', [['category', 'category']]);
      create(STORES.VAULT, 'id', [['tag', 'tag']]);
      create(STORES.EMBEDDINGS, 'id', [['sourceType', 'sourceType']]);
      create(STORES.SETTINGS, 'key');
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

async function runTx(storeName, mode, callback) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const request = callback(store);
    let result;

    if (request) {
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error);
    }

    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export const db = {
  uid(prefix = 'id') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  },

  async getAll(storeName) {
    return (await runTx(storeName, 'readonly', (s) => s.getAll())) || [];
  },

  async get(storeName, key) {
    return runTx(storeName, 'readonly', (s) => s.get(key));
  },

  async put(storeName, value) {
    const record = storeName === STORES.SETTINGS
      ? value
      : { updatedAt: Date.now(), ...value, id: value.id || this.uid(storeName) };
    await runTx(storeName, 'readwrite', (s) => s.put(record));
    return record;
  },

  async remove(storeName, key) {
    return runTx(storeName, 'readwrite', (s) => s.delete(key));
  },

  async getByIndex(storeName, indexName, query) {
    return (await runTx(storeName, 'readonly', (s) => s.index(indexName).getAll(query))) || [];
  },

  async clear(storeName) {
    return runTx(storeName, 'readwrite', (s) => s.clear());
  },

  async getSetting(key, fallback = null) {
    const row = await this.get(STORES.SETTINGS, key);
    return row ? row.value : fallback;
  },

  async setSetting(key, value) {
    return this.put(STORES.SETTINGS, { key, value, updatedAt: Date.now() });
  },

  /**
   * Exports all structured text/JSON stores for backup.
   * Large binary blobs in MEDIA/VAULT are skipped unless includeBlobs is true.
   */
  async exportJSON({ includeBlobs = false } = {}) {
    const payload = { version: 4, exportedAt: new Date().toISOString(), stores: {} };

    for (const storeName of Object.values(STORES)) {
      if (storeName === STORES.EMBEDDINGS) continue;
      const rows = await this.getAll(storeName);

      if (!includeBlobs && (storeName === STORES.MEDIA || storeName === STORES.VAULT)) {
        payload.stores[storeName] = rows.map(({ blob, fileBlob, ...meta }) => meta);
      } else {
        payload.stores[storeName] = rows;
      }
    }
    return payload;
  },

  async importJSON(payload) {
    if (!payload || !payload.stores) throw new Error('Invalid backup file format');
    const validStores = new Set(Object.values(STORES));

    for (const [storeName, rows] of Object.entries(payload.stores)) {
      if (!validStores.has(storeName) || !Array.isArray(rows)) continue;
      for (const row of rows) {
        await this.put(storeName, row);
      }
    }
  },

  async seedDefaults() {
    const initialized = await this.getSetting('app_initialized', false);
    if (initialized) return;

    await this.setSetting('voice_lang', 'en-IN'); // 'en-IN' | 'te-IN'
    await this.setSetting('alarm_difficulty', 'medium'); // 'easy' | 'medium' | 'hard'
    await this.setSetting('user_name', 'Srujan');
    await this.setSetting('app_initialized', true);
  }
};
