import { SCHEMA, initialState, validateEntry } from './domain.js';

const routineRanges = { mixedWindow: [1, 240], forgottenMinutes: [5, 240], nightStart: [0, 23], nightEnd: [0, 23] };
const defaults = initialState().settings;
const kinds = ['nursing', 'sleep'];
const valid = (condition, message) => { if (!condition) throw new Error(message); };
const text = (value, max) => typeof value === 'string' && value.length <= max;
const time = value => Number.isFinite(value) && value >= -8.64e15 && value <= 8.64e15;

function tags(values, max) {
  valid(Array.isArray(values) && values.length <= max, 'Pastilles invalides.');
  return values.map(tag => {
    valid(tag && text(tag.id, 120) && text(tag.label, 300) && text(tag.group, 80), 'Pastille invalide.');
    const { id, label, group, value } = tag;
    valid(value === undefined || value === null || ['boolean', 'string', 'number'].includes(typeof value), 'Valeur de pastille invalide.');
    return { id, label, group, value };
  });
}

function projectEntry(input, activeKind) {
  const { id, kind, start, end, mealId, offered, remaining, milk, quality, wakes, updatedAt } = input ?? {};
  valid(text(id, 120) && id.length && time(start) && (activeKind ? kind === activeKind && end === null : time(end)), 'Activité invalide.');
  const notes = input.notes ?? '';
  const place = input.place ?? null;
  valid(text(notes, 30_000) && (place === null || text(place, 300)), 'Notes ou lieu invalides.');
  const entry = { id, kind, start, end, updatedAt: time(updatedAt) ? updatedAt : start, tags: tags(input.tags, 100), notes, place };
  if (kind !== 'sleep') { valid(text(mealId, 120) && mealId.length, 'Repas invalide.'); entry.mealId = mealId; }
  if (kind === 'bottle') Object.assign(entry, { offered, remaining, milk });
  if (kind === 'sleep') Object.assign(entry, { quality, wakes });
  if (kind === 'nursing') {
    valid(Array.isArray(input.segments) && input.segments.length <= 4000, 'Segments invalides.');
    entry.segments = input.segments.map((segment, index) => {
      const { side, start, end } = segment ?? {};
      valid(time(start) && (time(end) || activeKind && end === null && index === input.segments.length - 1), 'Segment invalide.');
      return { side, start, end };
    });
    const noise = input.noise;
    entry.noise = noise && ['faible', 'moyen', 'élevé'].includes(noise.bucket) && time(noise.measuredAt) ? { bucket: noise.bucket, measuredAt: noise.measuredAt } : null;
  }
  if (activeKind) {
    const last = entry.segments?.at(-1);
    const validationEnd = Math.max(start, last?.start ?? start, last?.end ?? start);
    validateEntry({ ...entry, end: validationEnd, segments: entry.segments?.map(segment => ({ ...segment, end: segment.end ?? validationEnd })) });
  } else validateEntry(entry);
  return entry;
}

export function journalData(state) {
  valid(state?.schema === SCHEMA && Array.isArray(state.entries) && state.entries.length <= 50_000 && state.active && state.settings, 'Journal invalide ou trop volumineux.');
  const entries = state.entries.map(entry => projectEntry(entry)).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const active = Object.fromEntries(kinds.map(kind => [kind, state.active[kind] ? projectEntry(state.active[kind], kind) : null]));
  const ids = [...entries, ...Object.values(active).filter(Boolean)].map(entry => entry.id);
  valid(new Set(ids).size === ids.length, 'Activités en double.');
  const { theme, sleepPlaces, routines } = state.settings;
  valid(['auto', 'light', 'dark'].includes(theme) && Array.isArray(sleepPlaces) && sleepPlaces.length <= 1000 && sleepPlaces.every(place => text(place, 300)) && routines, 'Réglages invalides.');
  const routineData = Object.fromEntries(Object.entries(defaults.routines).map(([name, fallback]) => {
    const value = routines[name] ?? fallback;
    const range = routineRanges[name];
    valid(range ? Number.isInteger(value) && value >= range[0] && value <= range[1] : typeof value === 'boolean', 'Routine invalide.');
    return [name, value];
  }));
  return { schema: SCHEMA, entries, active, settings: { theme, tags: tags(state.settings.tags, 1000), sleepPlaces, routines: routineData } };
}

export const sameJournal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function withDeviceSettings(snapshot, existing = initialState()) {
  return { ...snapshot, revision: existing.revision ?? 0, settings: {
    ...snapshot.settings, habitualPlaces: existing.settings.habitualPlaces, geoEnabled: existing.settings.geoEnabled, micEnabled: existing.settings.micEnabled
  } };
}

export function mergeJournal(base, local, remote) {
  let conflict = false;
  const choose = (before, here, there) => {
    if (sameJournal(here, there) || sameJournal(before, there)) return here;
    if (sameJournal(before, here)) return there;
    conflict = true;
    return here;
  };
  const indexed = state => new Map([...state.entries, ...Object.values(state.active).filter(Boolean)].map(entry => [entry.id, entry]));
  const [original, device, server] = [base, local, remote].map(indexed);
  const ids = new Set([...original.keys(), ...device.keys(), ...server.keys()]);
  const entries = [], active = { nursing: null, sleep: null };
  for (const id of ids) {
    const entry = choose(original.get(id), device.get(id), server.get(id));
    if (!entry) continue;
    if (entry.end === null) {
      if (active[entry.kind]) conflict = true;
      active[entry.kind] = entry;
    } else entries.push(entry);
  }
  const settings = Object.fromEntries(Object.keys(local.settings).map(key => [key, key === 'routines'
    ? Object.fromEntries(Object.keys(local.settings.routines).map(name => [name, choose(base.settings.routines[name], local.settings.routines[name], remote.settings.routines[name])]))
    : choose(base.settings[key], local.settings[key], remote.settings[key])]));
  if (conflict) return null;
  const merged = journalData({ schema: SCHEMA, entries, active, settings });
  if (!sameJournal(merged, local) && !sameJournal(merged, remote)) for (const kind of kinds) {
    const timeline = [...merged.entries, ...Object.values(merged.active).filter(Boolean)].filter(entry => entry.kind === kind).sort((a, b) => a.start - b.start);
    if (timeline.some((entry, i) => i > 0 && entry.start < (timeline[i - 1].end ?? Infinity) && entry.end !== entry.start)) return null;
  }
  return merged;
}
