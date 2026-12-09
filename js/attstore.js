/* AttStore \u2014 attachment file storage in IndexedDB.
   Keeps potentially large attachment files (data URLs) out of localStorage,
   which caps out around 5 MB and breaks ALL saving when full. Only attachment
   metadata (id, name, size) lives in the planner state; the file bytes live
   here, keyed by attachment id. Every method resolves (never throws) so a
   missing/unavailable IndexedDB degrades to the old inline behaviour. */
(function (global) {
  'use strict';

  const DB_NAME = 'momentum-attachments';
  const STORE = 'files';
  let dbPromise = null;

  function available() {
    try { return !!(global.indexedDB && global.indexedDB.open); } catch (e) { return false; }
  }

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!available()) { reject(new Error('IndexedDB unavailable')); return; }
        let req;
        try { req = global.indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
          try { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); } catch (e) { /* ignore */ }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
        req.onblocked = () => reject(new Error('IndexedDB blocked'));
      });
      dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
  }

  function tx(mode, fn) {
    return open().then(db => new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(STORE, mode); } catch (e) { reject(e); return; }
      const store = t.objectStore(STORE);
      let result;
      try { result = fn(store); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error || new Error('IndexedDB transaction failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
    }));
  }

  function reqVal(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /* Put a file (data URL string) under an attachment id. Resolves true/false. */
  function put(id, dataUrl) {
    if (!available() || !id || typeof dataUrl !== 'string') return Promise.resolve(false);
    return tx('readwrite', store => store.put(dataUrl, String(id))).then(() => true).catch(err => {
      if (global.console && global.console.warn) global.console.warn('AttStore.put failed', id, err);
      return false;
    });
  }

  /* Get a file's data URL by attachment id. Resolves the string or null. */
  function get(id) {
    if (!available() || !id) return Promise.resolve(null);
    return tx('readonly', store => reqVal(store.get(String(id)))).then(v => (typeof v === 'string' ? v : null)).catch(() => null);
  }

  function del(id) {
    if (!available() || !id) return Promise.resolve(false);
    return tx('readwrite', store => store.delete(String(id))).then(() => true).catch(() => false);
  }

  function delMany(ids) {
    if (!available() || !ids || !ids.length) return Promise.resolve(0);
    return tx('readwrite', store => {
      ids.forEach(id => { try { store.delete(String(id)); } catch (e) { /* keep going */ } });
      return ids.length;
    }).catch(() => 0);
  }

  /* All stored files as { id: dataUrl } \u2014 used by backup export. */
  function exportAll() {
    if (!available()) return Promise.resolve({});
    return tx('readonly', store => reqVal(store.getAllKeys()).then(keys => {
      return reqVal(store.getAll()).then(vals => {
        const map = {};
        keys.forEach((k, i) => { if (typeof vals[i] === 'string') map[String(k)] = vals[i]; });
        return map;
      });
    })).catch(() => ({}));
  }

  /* Restore a { id: dataUrl } map (from a backup import). Resolves count stored. */
  function importAll(map) {
    if (!available() || !map || typeof map !== 'object') return Promise.resolve(0);
    const ids = Object.keys(map).filter(k => typeof map[k] === 'string');
    return tx('readwrite', store => {
      ids.forEach(id => { try { store.put(map[id], String(id)); } catch (e) { /* keep going */ } });
      return ids.length;
    }).catch(() => 0);
  }

  function count() {
    if (!available()) return Promise.resolve(0);
    return tx('readonly', store => reqVal(store.count())).then(n => (typeof n === 'number' ? n : 0)).catch(() => 0);
  }

  global.AttStore = { available, put, get, del, delMany, exportAll, importAll, count };
})(typeof window !== 'undefined' ? window : globalThis);
