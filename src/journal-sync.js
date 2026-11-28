import { request } from './accounts.js';
import { initialState } from './domain.js';
import { journalData, mergeJournal, sameJournal } from './journal-data.js';

export function createJournalSync(repository, { status, changed, unauthorized }) {
  const empty = journalData(initialState());
  const connection = new AbortController();
  let timer, active = false, scheduled = false, conflict = null;
  const signal = () => AbortSignal.any([connection.signal, AbortSignal.timeout(20_000)]);

  async function sync() {
    if (connection.signal.aborted) return;
    if (!navigator.onLine) { status('offline'); return; }
    if (active) { scheduled = true; return; }
    active = true;
    try {
      for (let attempt = 0; attempt < 6 && !connection.signal.aborted; attempt++) {
        const before = await repository.syncSnapshot();
        const local = journalData(before.local);
        const base = before.anchor.state ?? empty;
        const remote = await request(`/api/journal?since=${before.anchor.revision}`, { signal: signal() });
        if (connection.signal.aborted) return;
        if (remote.revision !== before.anchor.revision) {
          const latest = remote.state ?? empty;
          const merged = mergeJournal(base, local, latest);
          if (!merged) { conflict = { local, remote }; status('conflict'); return; }
          const replacement = sameJournal(merged, local) ? undefined : merged;
          const applied = await repository.applySync(before, remote, replacement);
          if (applied && replacement) changed();
          continue;
        }
        conflict = null;
        if (sameJournal(local, base)) { status('synced'); return; }
        status('saving');
        let saved;
        try { saved = await request('/api/journal', { method: 'PUT', data: { revision: remote.revision, state: local }, signal: signal() }); }
        catch (error) { if (error.status === 409) continue; throw error; }
        if (connection.signal.aborted) return;
        await repository.applySync(before, { ...saved, state: local });
      }
      scheduled = true;
    } catch (error) {
      if (connection.signal.aborted) return;
      if (error.status === 401) unauthorized();
      status('error', error instanceof TypeError ? 'Le serveur est momentanément inaccessible.' : error.message);
    } finally {
      active = false;
      if (scheduled) { scheduled = false; queue(400); }
    }
  }

  function queue(delay = 250) {
    if (connection.signal.aborted) return;
    clearTimeout(timer);
    timer = setTimeout(sync, delay);
  }

  return {
    queue,
    stop() { clearTimeout(timer); connection.abort(); },
    async choose(side) {
      if (!conflict || active) return false;
      active = true;
      try {
        const before = await repository.syncSnapshot();
        const remote = await request('/api/journal', { signal: signal() });
        if (remote.revision !== conflict.remote.revision || !sameJournal(conflict.local, journalData(before.local))) throw new Error('L’une des copies a changé. Vérifiez le journal et réessayez.');
        const replacement = side === 'server' ? remote.state ?? empty : undefined;
        if (!await repository.applySync(before, remote, replacement)) throw new Error('Le journal vient de changer. Réessayez.');
        if (replacement) changed();
        conflict = null;
        status('saving');
        return true;
      } finally { active = false; queue(0); }
    }
  };
}
