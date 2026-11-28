import assert from 'node:assert/strict';
import test from 'node:test';
import { initialState, startNursing, startSleep, stopActivity } from '../src/domain.js';
import { journalData, mergeJournal, withDeviceSettings } from '../src/journal-data.js';

const move = (state, kind, id, start, end) => {
  (kind === 'sleep' ? startSleep : startNursing)(state, start, ...(kind === 'sleep' ? [id] : [null, id, `${id}-meal`]));
  if (end !== null) stopActivity(state, kind, end);
  return state;
};

test('Journal merge preserves distinct IDs and an independently completed active activity', () => {
  const base = journalData(move(initialState(), 'nursing', 'nursing', 1000, null));
  const local = journalData(stopActivity(withDeviceSettings(structuredClone(base)), 'nursing', 5000));
  const remote = journalData(move(withDeviceSettings(structuredClone(base)), 'sleep', 'sleep', 1800, 4000));
  const merged = mergeJournal(base, local, remote);
  assert.deepEqual(merged.entries.map(entry => entry.id), ['nursing', 'sleep']);
  assert.equal(merged.active.nursing, null);
});

test('Conflicting edits and simultaneous timers never overwrite a copy automatically', () => {
  const base = journalData(move(initialState(), 'sleep', 'sleep', 1000, 3000));
  const local = structuredClone(base), remote = structuredClone(base);
  local.entries[0].notes = 'Version locale';
  remote.entries[0].notes = 'Version serveur';
  assert.equal(mergeJournal(base, local, remote), null);
  const empty = journalData(initialState());
  assert.equal(mergeJournal(empty, journalData(move(initialState(), 'sleep', 'a', 1000, null)), journalData(move(initialState(), 'sleep', 'b', 1200, null))), null);
});

test('Device coordinates and sensor consents are not part of the server snapshot', () => {
  const local = initialState();
  local.settings.micEnabled = true;
  local.settings.habitualPlaces.push({ label: 'Maison', latitude: 50.12, longitude: 4.55, radius: 300 });
  const snapshot = journalData(local);
  assert.equal(snapshot.settings.habitualPlaces, undefined);
  assert.equal(snapshot.settings.micEnabled, undefined);
  const restored = withDeviceSettings(snapshot, local);
  assert.deepEqual(restored.settings.habitualPlaces, local.settings.habitualPlaces);
  assert.equal(restored.settings.micEnabled, true);
  assert.equal(withDeviceSettings(snapshot).settings.micEnabled, false);
});
