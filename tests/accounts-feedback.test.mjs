import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server.mjs';
import { createStore } from '../api/store.mjs';
import { initialState, startSleep, stopActivity } from '../src/domain.js';

const origin = 'https://sille.example.test';
const password = 'phrase de test assez longue';

async function fixture(t, provider = {}) {
  const store = createStore(':memory:');
  const server = createApp({ store, origin, ...provider });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  function client() {
    let cookie;
    return async (path, { data, method = data === undefined ? 'GET' : 'POST', status = 200, headers = {}, body } = {}) => {
      const response = await fetch(base + path, { method, headers: { origin, ...(cookie ? { cookie } : {}), ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: data === undefined ? body : JSON.stringify(data) });
      const payload = await response.json();
      assert.equal(response.status, status, JSON.stringify(payload));
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) { assert.match(setCookie, /; HttpOnly; SameSite=Lax; Secure/); cookie = setCookie.split(';')[0]; }
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return payload;
    };
  }
  const admin = client();
  const adminInvite = store.invite('admin@example.test', 'admin');
  await admin('/api/invitation', { data: { token: adminInvite.token, password } });
  async function createTester(email) {
    const { link } = await admin('/api/admin/accounts', { data: { email }, status: 201 });
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('invitation');
    const account = client();
    const profile = await account('/api/invitation', { data: { token, password } });
    return { account, token, profile: profile.account };
  }
  return { admin, client, createTester };
}

test('Only the administrator invites accounts; tokens are single-use and sessions can be revoked', async t => {
  const { admin, client, createTester } = await fixture(t);
  const outsider = client();
  assert.deepEqual(await outsider('/api/session'), { account: null });
  await outsider('/api/admin/accounts', { data: { email: 'random@example.test' }, status: 401 });
  await outsider('/api/session/login', { data: { email: 'random@example.test', password }, status: 401 });
  const { account, token, profile } = await createTester('Tester@EXAMPLE.test');
  assert.equal(profile.email, 'tester@example.test');
  await outsider('/api/invitation', { data: { token, password }, status: 404 });
  await account('/api/admin/accounts', { status: 403 });
  await account('/api/session/logout', { data: {}, headers: { origin: 'https://elsewhere.example.test' }, status: 403 });
  await outsider('/api/session/login', { data: { email: profile.email, password } });
  await admin(`/api/admin/accounts/${profile.id}`, { method: 'PATCH', data: { disabled: true } });
  assert.deepEqual(await outsider('/api/session'), { account: null });
  await account('/api/feedback', { status: 401 });
  await outsider('/api/session/login', { data: { email: profile.email, password }, status: 401 });
});

test('Written feedback is private and idempotent; the administrator and author get their own notifications', async t => {
  const { admin, createTester } = await fixture(t);
  const { account } = await createTester('one@example.test');
  const { account: other } = await createTester('two@example.test');
  const id = randomUUID();
  const data = { id, area: 'Sommeil', type: 'Bug', message: 'Le bouton reste gris.', originalMessage: 'Alors le bouton reste gris.', originalKind: 'transcript', analysisStatus: 'ready', summary: { title: 'Fake' } };
  const saved = await account('/api/feedback', { data, status: 201 });
  assert.equal(saved.originalMessage, data.originalMessage);
  assert.equal(saved.analysisStatus, 'unavailable');
  assert.notEqual(saved.summary.title, 'Fake');
  await account('/api/feedback', { data });
  assert.equal((await admin('/api/notifications')).count, 1);
  assert.equal((await admin('/api/feedback')).items.length, 1);
  assert.equal((await other('/api/feedback')).items.length, 0);
  await other(`/api/feedback/${id}`, { status: 404 });
  await other(`/api/admin/feedback/${id}`, { method: 'DELETE', status: 403 });
  await account(`/api/feedback/${id}/analyse`, { method: 'POST', status: 503 });
  await admin(`/api/admin/feedback/${id}`, { method: 'PATCH', data: { status: 'En cours', reply: 'Merci pour le signalement.' } });
  const notifications = await account('/api/notifications');
  assert.equal(notifications.items[0].kind, 'reply');
  assert.equal(notifications.count, 1);
  await other('/api/notifications/read', { data: { id: notifications.items[0].id } });
  assert.equal((await account('/api/notifications')).count, 1);
  await account('/api/notifications/read', { data: { id: notifications.items[0].id } });
  assert.equal((await account('/api/notifications')).count, 0);
  await admin(`/api/admin/feedback/${id}`, { method: 'DELETE' });
  await account(`/api/feedback/${id}`, { status: 404 });
});

test('Voice retries reuse completed segments; the analysis remains distinct from the original', async t => {
  let transcriptionCalls = 0;
  const source = 'Le bouton reste gris.';
  const cleanup = 'Le bouton de sauvegarde reste gris.';
  const fetchImpl = async url => {
    if (url.endsWith('/audio/transcriptions')) {
      transcriptionCalls++;
      if (transcriptionCalls === 2) return new Response(null, { status: 503 });
      return Response.json({ text: source });
    }
    return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ cleanedMessage: cleanup, summary: { title: 'Bouton gris', context: 'Journal', observed: 'A fake statement', expected: 'Le bouton est actif.', steps: [], requests: [], uncertainties: [] }, evidence: { observed: [source, 'phrase absente'], steps: [] } }) }] }] });
  };
  const { createTester, admin } = await fixture(t, { apiKey: 'simulation', fetchImpl });
  const { account } = await createTester('voice@example.test');
  await admin('/api/admin/feedback-settings', { method: 'PUT', data: { maxMinutes: 5 } });
  assert.equal((await account('/api/feedback/capabilities')).maxSeconds, 300);
  const jobId = randomUUID();
  const part = (index, text, status) => account('/api/feedback/transcribe', { method: 'POST', body: text, status, headers: { 'Content-Type': 'audio/webm', 'X-Audio-Duration': '3', 'X-Feedback-Job': jobId, 'X-Feedback-Part': String(index) } });
  await part(0, 'first', 200);
  await part(1, 'second', 502);
  await part(0, 'first', 200);
  await part(1, 'second', 200);
  assert.equal(transcriptionCalls, 3);
  const result = await account('/api/feedback/voice-complete', { data: { jobId, count: 2 } });
  assert.equal(result.cleanedMessage, `${cleanup}\n\n${cleanup}`);
  assert.equal(result.originalMessage, `${source}\n\n${source}`);
  assert.equal(result.summary.observed, source);
  assert.equal(result.summary.title, 'Bouton gris');
  assert.ok(result.summary.uncertainties.length);
});

test('Journal writes are account-scoped and versioned; administrator consultation is read-only', async t => {
  const { admin, client, createTester } = await fixture(t);
  const anonymous = client();
  const { account, profile } = await createTester('journal@example.test');
  const { account: other } = await createTester('other@example.test');
  await anonymous('/api/journal', { status: 401 });
  const adminPath = `/api/admin/accounts/${profile.id}/journal`;
  await other(adminPath, { status: 403 });
  const journal = stopActivity(startSleep(initialState(), 10_000, randomUUID(), 'Berceau'), 'sleep', 20_000);
  journal.entries[0].notes = 'Journal de test';
  journal.entries[0].latitude = 50.12;
  journal.settings.habitualPlaces.push({ label: 'Maison', latitude: 50.12, longitude: 4.55, radius: 300 });
  journal.settings.geoEnabled = true;
  const put = (state, revision, status = 200) => account('/api/journal', { method: 'PUT', data: { state, revision }, status });
  assert.equal((await put(journal, 0)).revision, 1);
  assert.equal((await put(journal, 0)).revision, 1);
  assert.equal((await account('/api/journal?since=1')).state, undefined);
  const inspected = await admin(adminPath);
  assert.equal(inspected.subject.email, profile.email);
  assert.equal(inspected.state.entries[0].notes, 'Journal de test');
  assert.equal(inspected.state.entries[0].latitude, undefined);
  assert.equal(inspected.state.settings.habitualPlaces, undefined);
  assert.equal(inspected.state.settings.geoEnabled, undefined);
  assert.equal((await other('/api/journal')).state, null);
  assert.equal((await admin('/api/journal')).state, null);
  const edit = structuredClone(journal);
  edit.entries[0].notes = 'Nouvelle version';
  await put(edit, 0, 409);
  await admin(adminPath, { method: 'PUT', data: { state: edit, revision: 1 }, status: 404 });
  assert.equal((await put(edit, 1)).revision, 2);
  assert.equal((await account('/api/journal')).state.entries[0].notes, 'Nouvelle version');
  await put({ ...edit, entries: [edit.entries[0], edit.entries[0]] }, 2, 400);
});
