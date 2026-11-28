import { initialState, SCHEMA } from './domain.js';
import { withDeviceSettings } from './journal-data.js';

const DB_NAME = 'bebesuivi-local-v1';
let dbPromise;
export function openDB() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('states');
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => reject(new Error('Fermez les autres onglets BébéSuivi pour mettre le stockage à jour.'));
  });
  return dbPromise;
}

export class LocalRepository {
  constructor(onExternalChange = () => {}, accountId = '') {
    this.accountId = accountId;
    this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(`bebesuivi-changes:${accountId}`) : null;
    if (this.channel) this.channel.onmessage = onExternalChange;
  }

  key(mode) { return this.accountId ? `${this.accountId}:${mode}` : mode; }
  close() { this.channel?.close(); this.channel = null; }

  async read(mode = 'real') {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('states', 'readonly');
      const request = tx.objectStore('states').get(this.key(mode));
      tx.oncomplete = () => resolve(request.result ?? initialState());
      tx.onabort = tx.onerror = () => reject(tx.error ?? request.error);
    });
  }

  async mutate(mode, reducer) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      let tx;
      try { tx = db.transaction('states', 'readwrite', { durability: 'strict' }); }
      catch { tx = db.transaction('states', 'readwrite'); }
      const store = tx.objectStore('states');
      const key = this.key(mode);
      const request = store.get(key);
      let next, problem;
      request.onsuccess = () => {
        try {
          const current = request.result ?? initialState();
          if (current.schema !== SCHEMA) throw new Error('Version de données non prise en charge.');
          next = reducer(current);
          if (!next || typeof next.then === 'function') throw new Error('Transaction invalide.');
          next.revision = (current.revision ?? 0) + 1;
          store.put(next, key);
        } catch (error) { problem = error; tx.abort(); }
      };
      tx.oncomplete = () => { this.channel?.postMessage({ mode, revision: next.revision }); resolve(next); };
      tx.onabort = tx.onerror = () => reject(problem ?? tx.error ?? new Error('L’enregistrement local a échoué.'));
    });
  }

  async legacyJournal(copy = false) {
    if (!this.accountId) return false;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('states', copy ? 'readwrite' : 'readonly');
      const store = tx.objectStore('states');
      const legacy = store.get('real');
      const claim = store.get('legacy-claimed');
      const current = store.get(this.key('real'));
      const defaultSettings = JSON.stringify(initialState().settings);
      const hasJournal = state => state && (state.entries?.length || Object.values(state.active ?? {}).some(Boolean) || JSON.stringify(state.settings) !== defaultSettings);
      let available = false;
      current.onsuccess = () => {
        const old = legacy.result;
        available = !claim.result && old?.schema === SCHEMA && Boolean(hasJournal(old)) && !hasJournal(current.result);
        if (copy && available) { store.put(old, this.key('real')); store.put(this.accountId, 'legacy-claimed'); }
      };
      tx.oncomplete = () => { if (copy && available) this.channel?.postMessage({ mode: 'real' }); resolve(available); };
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Impossible de récupérer le journal local.'));
    });
  }

  async syncSnapshot() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('states', 'readonly');
      const store = tx.objectStore('states');
      const local = store.get(this.key('real'));
      const anchor = store.get(this.key('server-anchor'));
      tx.oncomplete = () => resolve({ local: local.result ?? initialState(), anchor: anchor.result ?? { revision: 0, state: null } });
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }

  async applySync(expected, server, replacement) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('states', 'readwrite');
      const store = tx.objectStore('states');
      const local = store.get(this.key('real'));
      const anchor = store.get(this.key('server-anchor'));
      let applied = false;
      anchor.onsuccess = () => {
        const latest = local.result ?? initialState();
        if ((anchor.result?.revision ?? 0) !== expected.anchor.revision) return;
        if (replacement && latest.revision !== expected.local.revision) return;
        if (replacement) store.put({ ...withDeviceSettings(replacement, latest), revision: latest.revision + 1 }, this.key('real'));
        store.put(server, this.key('server-anchor'));
        applied = true;
      };
      tx.oncomplete = () => { if (applied && replacement) this.channel?.postMessage({ mode: 'real' }); resolve(applied); };
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }
}
